//! prefill Notes API: accounts and sessions, plans and storage limits, and the
//! launch waitlist. Zero-knowledge: it stores ciphertext and public keys only.

mod auth;
mod util;
mod waitlist;

use std::{net::SocketAddr, sync::Arc, time::Duration};

use axum::{
    extract::State,
    http::StatusCode,
    routing::{get, post},
    Router,
};
use sqlx::{
    postgres::{PgConnectOptions, PgPoolOptions},
    PgPool,
};
use tower_http::trace::TraceLayer;
use tracing_subscriber::EnvFilter;
use util::RateLimiter;

/// The schema this service owns inside a shared Postgres. One schema per product.
const DEFAULT_SCHEMA: &str = "prefill_notes";
const TEN_MINUTES: Duration = Duration::from_secs(10 * 60);

pub struct Limits {
    pub waitlist: RateLimiter,
    pub prelogin: RateLimiter,
    pub signup: RateLimiter,
    pub login_ip: RateLimiter,
    pub login_email: RateLimiter,
}

impl Limits {
    fn new() -> Self {
        Self {
            waitlist: RateLimiter::new(5, TEN_MINUTES),
            prelogin: RateLimiter::new(60, TEN_MINUTES),
            signup: RateLimiter::new(10, TEN_MINUTES),
            login_ip: RateLimiter::new(30, TEN_MINUTES),
            login_email: RateLimiter::new(10, TEN_MINUTES),
        }
    }
}

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub limits: Arc<Limits>,
    pub trust_proxy: bool,
    pub cookie_secure: bool,
    /// Server secret: makes the salts shown for unknown emails unguessable.
    pub secret: Arc<[u8]>,
    /// Salt and hash burned on logins for unknown emails.
    pub dummy_auth: Arc<([u8; 16], [u8; 32])>,
}

/// Schema names are interpolated into `CREATE SCHEMA`, so only allow plain identifiers.
fn valid_schema(name: &str) -> bool {
    let mut chars = name.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_lowercase() || c == '_')
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
        && name.len() <= 63
        && !name.starts_with("pg_")
}

/// Create the schema if it is missing. Checks first, so a role that owns an
/// existing schema but cannot create schemas in the database still starts.
async fn ensure_schema(db: &PgPool, schema: &str) -> anyhow::Result<()> {
    let exists: bool = sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = $1)")
        .bind(schema)
        .fetch_one(db)
        .await?;
    if !exists {
        // Safe: `schema` passed `valid_schema` (lowercase letters, digits, `_`).
        sqlx::query(sqlx::AssertSqlSafe(format!("CREATE SCHEMA \"{schema}\"")))
            .execute(db)
            .await?;
        tracing::info!(schema, "created schema");
    }
    Ok(())
}

async fn health(State(state): State<AppState>) -> StatusCode {
    match sqlx::query("SELECT 1").execute(&state.db).await {
        Ok(_) => StatusCode::OK,
        Err(_) => StatusCode::SERVICE_UNAVAILABLE,
    }
}

fn router(state: AppState) -> Router {
    Router::new()
        .route("/api/health", get(health))
        .route("/api/waitlist", post(waitlist::signup))
        .route("/api/auth/prelogin", post(auth::prelogin))
        .route("/api/auth/signup", post(auth::signup))
        .route("/api/auth/login", post(auth::login))
        .route("/api/auth/logout", post(auth::logout))
        .route("/api/me", get(auth::me))
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

fn env_flag(name: &str, default: bool) -> bool {
    match std::env::var(name).as_deref() {
        Ok("1" | "true") => true,
        Ok("0" | "false") => false,
        _ => default,
    }
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();
    let json_logs = std::env::var("LOG_FORMAT").is_ok_and(|v| v == "json");
    let filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("notes_api=info,tower_http=info"));
    if json_logs {
        tracing_subscriber::fmt().json().with_env_filter(filter).init();
    } else {
        tracing_subscriber::fmt().with_env_filter(filter).init();
    }

    let database_url = std::env::var("DATABASE_URL")
        .ok()
        .filter(|v| !v.is_empty())
        .ok_or_else(|| anyhow::anyhow!("DATABASE_URL is not set; point it at the shared Postgres"))?;
    let secret = std::env::var("AUTH_SECRET").unwrap_or_default();
    anyhow::ensure!(
        secret.len() >= 32,
        "AUTH_SECRET must be set to at least 32 random characters (e.g. `openssl rand -base64 32`)"
    );
    let bind: SocketAddr = std::env::var("BIND_ADDR")
        .unwrap_or_else(|_| "127.0.0.1:8080".into())
        .parse()?;
    let trust_proxy = env_flag("TRUST_PROXY", false);
    // Secure cookies are the default; turn off only for plain-http local dev.
    let cookie_secure = env_flag("COOKIE_SECURE", true);

    let schema = std::env::var("DATABASE_SCHEMA").unwrap_or_else(|_| DEFAULT_SCHEMA.into());
    anyhow::ensure!(valid_schema(&schema), "DATABASE_SCHEMA must be a lowercase identifier, got {schema:?}");

    // Every connection resolves unqualified names in this schema only, so the
    // tables and sqlx's own `_sqlx_migrations` never land in `public` or in
    // another product's schema.
    let options = database_url
        .parse::<PgConnectOptions>()?
        .options([("search_path", schema.as_str())]);
    let db = PgPoolOptions::new()
        .max_connections(5)
        .acquire_timeout(Duration::from_secs(5))
        .connect_with(options)
        .await?;
    ensure_schema(&db, &schema).await?;
    sqlx::migrate!("./migrations").run(&db).await?;
    tracing::info!(schema, "migrations applied");

    let state = AppState {
        db,
        limits: Arc::new(Limits::new()),
        trust_proxy,
        cookie_secure,
        secret: secret.into_bytes().into(),
        dummy_auth: Arc::new(auth::make_dummy_auth()),
    };
    let listener = tokio::net::TcpListener::bind(bind).await?;
    tracing::info!(%bind, "notes-api listening");
    axum::serve(listener, router(state).into_make_service_with_connect_info::<SocketAddr>())
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn schema_names() {
        for ok in ["prefill_notes", "notes", "_x1"] {
            assert!(valid_schema(ok), "{ok}");
        }
        for bad in ["", "Notes", "1notes", "pg_temp", "a-b", "a\"; DROP", "public.x"] {
            assert!(!valid_schema(bad), "{bad}");
        }
    }
}

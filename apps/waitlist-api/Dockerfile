FROM rust:1-slim AS build
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY apps/waitlist-api apps/waitlist-api
RUN cargo build --release -p waitlist-api

FROM debian:stable-slim
RUN useradd --system --uid 10001 app
COPY --from=build /src/target/release/waitlist-api /usr/local/bin/waitlist-api
USER app
EXPOSE 8080
CMD ["waitlist-api"]

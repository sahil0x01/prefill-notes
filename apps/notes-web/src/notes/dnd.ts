/** What is being dragged, carried in dataTransfer so the sidebar and the tab bars can tell. */
export const TYPE_PAGE = "application/x-prefill-page";
export const TYPE_FOLDER = "application/x-prefill-folder";
export const TYPE_TAB = "application/x-prefill-tab";

export const dragHas = (e: { dataTransfer: DataTransfer | null }, ...types: string[]) =>
  !!e.dataTransfer && types.some((t) => e.dataTransfer!.types.includes(t));

/**
 * Ephemeral frontend-only UI state tracking canvas selection handles independently
 * from the element currently displayed in the Elements inspector panel.
 *
 * Neither field is persisted to the database, localStorage, or sessionStorage.
 */
export interface InspectorSelectionState<TRef> {
  /** Element currently showing active transform handles on the canvas. */
  canvasSelected: TRef | null;
  /** Last explicitly selected valid element shown inside the Elements inspector. */
  inspectorTarget: TRef | null;
}

export function createEmptyInspectorSelection<TRef>(): InspectorSelectionState<TRef> {
  return {
    canvasSelected: null,
    inspectorTarget: null,
  };
}

/**
 * Selects an element explicitly on the canvas and promotes it into the Elements inspector.
 */
export function selectCanvasElement<TRef>(ref: TRef): InspectorSelectionState<TRef> {
  return {
    canvasSelected: ref,
    inspectorTarget: ref,
  };
}

/**
 * Hides canvas transform handles (e.g. clicking blank canvas or pressing Escape)
 * while retaining the last valid element in the Elements inspector.
 */
export function dismissCanvasSelection<TRef>(
  state: InspectorSelectionState<TRef>
): InspectorSelectionState<TRef> {
  if (state.canvasSelected === null) return state;
  return {
    canvasSelected: null,
    inspectorTarget: state.inspectorTarget,
  };
}

/**
 * Clears any canvas or inspector reference that no longer exists in the active context
 * (for instance after deleting an element or undo/redo removing it).
 */
export function reconcileInspectorSelection<TRef>(
  state: InspectorSelectionState<TRef>,
  isValid: (ref: TRef) => boolean
): InspectorSelectionState<TRef> {
  const nextCanvas =
    state.canvasSelected !== null && isValid(state.canvasSelected)
      ? state.canvasSelected
      : null;
  const nextInspector =
    state.inspectorTarget !== null && isValid(state.inspectorTarget)
      ? state.inspectorTarget
      : null;

  if (
    nextCanvas === state.canvasSelected &&
    nextInspector === state.inspectorTarget
  ) {
    return state;
  }

  return {
    canvasSelected: nextCanvas,
    inspectorTarget: nextInspector,
  };
}

/**
 * Clears all selection and inspector state (e.g. switching page, journal, or closing editor).
 */
export function clearInspectorSelection<TRef>(): InspectorSelectionState<TRef> {
  return createEmptyInspectorSelection();
}

/**
 * uiPreferences.js
 * Normalizes, validates, and merges per-user UI preferences stored in usuarios.ui_preferences_json.
 * Currently tracks independent first-save destination animations for My Collection.
 */

const SAVE_ANIMATION_CONTEXTS = [
  'journalPageEditMode',
  'journalWritingMode',
  'journalCoverEditMode',
];

function getDefaultSaveAnimationState() {
  return {
    journalPageEditMode: false,
    journalWritingMode: false,
    journalCoverEditMode: false,
  };
}

function getDefaultUiPreferences() {
  return {
    myCollectionSaveAnimation: getDefaultSaveAnimationState(),
  };
}

function parseUiPreferences(raw) {
  let parsed = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return getDefaultUiPreferences();
    }
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return getDefaultUiPreferences();
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return getDefaultUiPreferences();
  }

  const anim =
    parsed.myCollectionSaveAnimation &&
    typeof parsed.myCollectionSaveAnimation === 'object' &&
    !Array.isArray(parsed.myCollectionSaveAnimation)
      ? parsed.myCollectionSaveAnimation
      : {};

  return {
    myCollectionSaveAnimation: {
      journalPageEditMode: Boolean(anim.journalPageEditMode),
      journalWritingMode: Boolean(anim.journalWritingMode),
      journalCoverEditMode: Boolean(anim.journalCoverEditMode),
    },
  };
}

function validateSaveAnimationPatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { valid: false, error: 'myCollectionSaveAnimation must be an object.' };
  }

  const keys = Object.keys(patch);
  if (keys.length === 0) {
    return { valid: false, error: 'myCollectionSaveAnimation must specify at least one saving context.' };
  }

  const sanitized = {};
  for (const key of keys) {
    if (!SAVE_ANIMATION_CONTEXTS.includes(key)) {
      return { valid: false, error: `Invalid save animation context: ${key}` };
    }
    if (typeof patch[key] !== 'boolean') {
      return { valid: false, error: `Save animation flag "${key}" must be a boolean.` };
    }
    sanitized[key] = patch[key];
  }

  return { valid: true, sanitized };
}

function mergeUiPreferences(currentRaw, saveAnimationPatch) {
  const current = parseUiPreferences(currentRaw);
  const nextAnimation = { ...current.myCollectionSaveAnimation };

  if (saveAnimationPatch && typeof saveAnimationPatch === 'object') {
    for (const ctx of SAVE_ANIMATION_CONTEXTS) {
      if (Object.prototype.hasOwnProperty.call(saveAnimationPatch, ctx)) {
        nextAnimation[ctx] = Boolean(saveAnimationPatch[ctx]);
      }
    }
  }

  return {
    ...current,
    myCollectionSaveAnimation: nextAnimation,
  };
}

module.exports = {
  SAVE_ANIMATION_CONTEXTS,
  getDefaultSaveAnimationState,
  getDefaultUiPreferences,
  parseUiPreferences,
  validateSaveAnimationPatch,
  mergeUiPreferences,
};

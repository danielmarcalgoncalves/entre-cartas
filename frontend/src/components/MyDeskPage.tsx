"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import { useAuth } from "@/hooks/useAuth";
import { api } from "@/services/api";
import AuthSessionLoadingScreen from "@/components/auth/AuthSessionLoadingScreen";
import AvatarPickerModal, { type DefaultAvatarItem } from "@/components/my-desk/AvatarPickerModal";
import DailyPromptCard from "@/components/my-desk/DailyPromptCard";
import QuickNotesPad from "@/components/my-desk/QuickNotesPad";
import DeskJournalObject from "@/components/journal/DeskJournalObject";
import {
  createBlankCoverDesign,
  normalizeCoverDesign,
  type NotebookCoverDesign,
} from "@/lib/cover-design";
import {
  ACTIVE_NOTEBOOK_ID_KEY,
  JOURNAL_UPDATED_EVENT,
  filterWrittenPages,
  getNotebookById,
  getNotebookTheme,
  loadUserNotebooks,
} from "@/lib/journal-storage";
import {
  DEFAULT_POLAROID_FRAME_SIZE,
  DEFAULT_PROFILE_PHOTO_CROP,
  MAX_CROP_ZOOM,
  MIN_CROP_ZOOM,
  areCropStatesEqual,
  canAdjustCurrentPhoto,
  clampCropState,
  computeCropLayout,
  panCropStateByDelta,
  parseStoredCropState,
  renderCroppedPhotoFile,
  zoomCropState,
  type Dimensions,
  type ProfilePhotoCropState,
} from "@/lib/profile-photo-crop";
import "./my-desk/my-desk.css";

interface DeskToast {
  id: number;
  message: string;
  type: "success" | "error";
}

/**
 * Formats the user's full name to a strict visual maximum (13 characters)
 * so it never overflows the Polaroid caption area, while keeping the full
 * name intact in the user's profile.
 */
function formatPolaroidCaption(rawName: string): string {
  const cleaned = (rawName || "NAME").trim().toUpperCase();
  if (cleaned.length <= 13) return cleaned;

  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const firstWithInitial = `${parts[0]} ${parts[parts.length - 1][0]}.`;
    if (firstWithInitial.length <= 13) return firstWithInitial;
  }
  if (parts[0] && parts[0].length <= 13) {
    return parts[0];
  }
  return `${cleaned.slice(0, 12)}…`;
}

export default function MyDeskPage() {
  const router = useRouter();
  const { user, loading, restoringSession, refreshUser } = useAuth();

  // DOM Refs for GSAP physical hover & entrance animations
  const stageRef = useRef<HTMLDivElement>(null);
  const polaroidWrapperRef = useRef<HTMLDivElement>(null);
  const polaroidShadowRef = useRef<HTMLDivElement>(null);
  const journalObjectRef = useRef<HTMLAnchorElement>(null);
  const [isJournalFocused, setIsJournalFocused] = useState(false);
  const dailyPromptColRef = useRef<HTMLElement>(null);
  const bioTextareaRef = useRef<HTMLTextAreaElement>(null);

  // Active Notebook metadata for personalized cover display
  const [activeNotebookId, setActiveNotebookId] = useState<string | null>(null);
  const [notebookTitle, setNotebookTitle] = useState<string>("Between Letters");
  const [notebookPageCount, setNotebookPageCount] = useState<number>(0);
  const [notebookColorId, setNotebookColorId] = useState<string>("marrom");
  const [activeCoverDesign, setActiveCoverDesign] = useState<NotebookCoverDesign>(() =>
    createBlankCoverDesign("marrom")
  );

  // Biography ("About Me") state — connected to backend profile
  const [bio, setBio] = useState<string>("");
  const [editBioValue, setEditBioValue] = useState<string>("");
  const [isEditingBio, setIsEditingBio] = useState(false);
  const [isBioOpen, setIsBioOpen] = useState(false);
  const [isSavingBio, setIsSavingBio] = useState(false);

  // Polaroid Name editing state
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameValue, setNameValue] = useState<string>("");
  const [isSavingName, setIsSavingName] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Polaroid Photo upload, drag-drop, default avatar picker, and crop/reposition state
  const [isAvatarPickerOpen, setIsAvatarPickerOpen] = useState(false);
  const [photoLoadError, setPhotoLoadError] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isSavingCrop, setIsSavingCrop] = useState(false);
  const [localPhotoUrl, setLocalPhotoUrl] = useState<string | null>(null);
  const [pendingUploadFile, setPendingUploadFile] = useState<File | null>(null);
  const pendingObjectUrlRef = useRef<string | null>(null);
  const [isCropMode, setIsCropMode] = useState(false);
  const [crop, setCrop] = useState<ProfilePhotoCropState>(DEFAULT_PROFILE_PHOTO_CROP);
  const cropSnapshotRef = useRef<ProfilePhotoCropState>(DEFAULT_PROFILE_PHOTO_CROP);
  const photoWindowRef = useRef<HTMLDivElement>(null);
  const photoImgRef = useRef<HTMLImageElement>(null);
  const [frameSize, setFrameSize] = useState<Dimensions>(DEFAULT_POLAROID_FRAME_SIZE);
  const [imageNaturalSize, setImageNaturalSize] = useState<Dimensions | null>(null);
  const isPanningRef = useRef(false);
  const panStartRef = useRef<{ x: number; y: number; startCrop: ProfilePhotoCropState }>({
    x: 0,
    y: 0,
    startCrop: DEFAULT_PROFILE_PHOTO_CROP,
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Toast feedback
  const [toast, setToast] = useState<DeskToast | null>(null);
  const toastTimerRef = useRef<NodeJS.Timeout | null>(null);

  const showToast = useCallback((message: string, type: "success" | "error" = "success") => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), message, type });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  const cropStorageKey = `entre-cartas:polaroid-crop:${user?.id || "guest"}`;

  // Load saved crop state
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = window.localStorage.getItem(cropStorageKey);
      setCrop(parseStoredCropState(saved));
    } catch {
      // Ignore storage parse issues
    }
  }, [cropStorageKey]);

  // Measure actual Polaroid photo frame dimensions dynamically for zero-margin math
  useEffect(() => {
    const frameEl = photoWindowRef.current;
    if (!frameEl || typeof window === "undefined") return;
    const measureFrame = () => {
      const rect = frameEl.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setFrameSize({ width: rect.width, height: rect.height });
      }
    };
    measureFrame();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measureFrame);
    observer.observe(frameEl);
    return () => observer.disconnect();
  }, [loading]);

  // Cleanup any staged object URL when component unmounts
  useEffect(() => {
    return () => {
      if (pendingObjectUrlRef.current) {
        try {
          URL.revokeObjectURL(pendingObjectUrlRef.current);
        } catch {}
        pendingObjectUrlRef.current = null;
      }
    };
  }, []);

  // Load active notebook details for cover personalization
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!user?.id) {
      setActiveNotebookId(null);
      setNotebookTitle("Between Letters");
      setNotebookPageCount(0);
      setNotebookColorId("marrom");
      setActiveCoverDesign(createBlankCoverDesign("marrom"));
      return;
    }
    const syncNotebookMeta = () => {
      try {
        const activeId = window.localStorage.getItem(ACTIVE_NOTEBOOK_ID_KEY);
        const found = activeId ? getNotebookById(activeId, user.id) : null;
        const userNbs = loadUserNotebooks(user.id);
        const target = found || (userNbs.length > 0 ? userNbs[0] : null);
        if (target) {
          const themeId = getNotebookTheme(target.corCapa).id;
          setActiveNotebookId(target.id);
          setNotebookTitle(target.nome?.trim() || "Between Letters");
          setNotebookPageCount(filterWrittenPages(target.paginas).length);
          setNotebookColorId(themeId);
          setActiveCoverDesign(normalizeCoverDesign(target.capa, themeId));
        } else {
          setActiveNotebookId(null);
          setNotebookTitle("Between Letters");
          setNotebookPageCount(0);
          setNotebookColorId("marrom");
          setActiveCoverDesign(createBlankCoverDesign("marrom"));
        }
      } catch {
        // Keep defaults
      }
    };
    syncNotebookMeta();
    window.addEventListener(JOURNAL_UPDATED_EVENT, syncNotebookMeta);
    window.addEventListener("storage", syncNotebookMeta);
    return () => {
      window.removeEventListener(JOURNAL_UPDATED_EVENT, syncNotebookMeta);
      window.removeEventListener("storage", syncNotebookMeta);
    };
  }, [user?.id]);

  // Redirect unauthenticated visitors once initial session verification finishes
  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  // Sync user profile data from auth context
  useEffect(() => {
    if (user) {
      setNameValue(user.nome || "");
      if (user.bio !== undefined && user.bio !== null) {
        setBio(user.bio);
        if (!isEditingBio) {
          setEditBioValue(user.bio);
        }
      }
      if (!pendingObjectUrlRef.current) {
        setLocalPhotoUrl(user.foto_url || null);
      }
    } else {
      if (!pendingObjectUrlRef.current) {
        setLocalPhotoUrl(null);
      }
      setNameValue("");
      setBio("");
      setEditBioValue("");
    }
  }, [user, isEditingBio]);

  // Fetch authoritative profile from backend on mount & when user session resolves
  useEffect(() => {
    if (loading || !user) return;
    let mounted = true;
    api.profile
      .get()
      .then((data: any) => {
        if (!mounted || !data?.usuario) return;
        const u = data.usuario;
        if (typeof u.bio === "string") {
          setBio(u.bio);
          setEditBioValue(u.bio);
        } else if (u.bio === null) {
          setBio("");
          setEditBioValue("");
        }
        if (u.nome) setNameValue(u.nome);
        if (u.foto_url && !pendingObjectUrlRef.current) setLocalPhotoUrl(u.foto_url);
      })
      .catch(() => {
        // Fallback to auth context user data
      });
    return () => {
      mounted = false;
    };
  }, [loading, user?.id]);

  // Initial GSAP Desk Placement & Settle Animation (runs after loading completes)
  useEffect(() => {
    if (loading || typeof window === "undefined" || !stageRef.current) return;
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const ctx = gsap.context(() => {
      if (polaroidWrapperRef.current) {
        gsap.set(polaroidWrapperRef.current, {
          rotation: -2.4,
          transformOrigin: "50% 50%",
        });
      }
      if (dailyPromptColRef.current) {
        gsap.set(dailyPromptColRef.current, {
          rotation: 1.4,
          transformOrigin: "50% 50%",
        });
      }

      if (prefersReducedMotion) return;

      const tl = gsap.timeline({ defaults: { ease: "power3.out" } });

      if (polaroidWrapperRef.current) {
        tl.fromTo(
          polaroidWrapperRef.current,
          { opacity: 0, y: -18, rotation: -5 },
          { opacity: 1, y: 0, rotation: -2.4, duration: 0.65 },
          0.08
        );
      }
      if (journalObjectRef.current) {
        tl.fromTo(
          journalObjectRef.current,
          { opacity: 0, y: 22, scale: 0.96 },
          { opacity: 1, y: 0, scale: 1, duration: 0.72 },
          0.16
        );
      }
      if (dailyPromptColRef.current) {
        tl.fromTo(
          dailyPromptColRef.current,
          { opacity: 0, y: 18, rotation: 3.2, scale: 0.97 },
          { opacity: 1, y: 0, rotation: 1.4, scale: 1, duration: 0.68 },
          0.22
        );
      }
    }, stageRef);

    return () => ctx.revert();
  }, [loading]);

  // ==========================================================================
  // GSAP Physical Hover Handlers: Polaroid Portrait
  // ==========================================================================
  const handlePolaroidMouseEnter = () => {
    if (isCropMode || !polaroidWrapperRef.current || !polaroidShadowRef.current) return;
    gsap.killTweensOf([polaroidWrapperRef.current, polaroidShadowRef.current]);

    gsap.to(polaroidWrapperRef.current, {
      y: -5,
      scale: 1.02,
      rotation: -1.2,
      duration: 0.32,
      ease: "power2.out",
    });

    gsap.to(polaroidShadowRef.current, {
      x: 4,
      y: 10,
      scale: 1.03,
      filter: "blur(15px)",
      duration: 0.32,
      ease: "power2.out",
    });
  };

  const handlePolaroidMouseLeave = () => {
    if (isCropMode || !polaroidWrapperRef.current || !polaroidShadowRef.current) return;
    gsap.killTweensOf([polaroidWrapperRef.current, polaroidShadowRef.current]);

    gsap.to(polaroidWrapperRef.current, {
      y: 0,
      scale: 1,
      rotation: -2.4,
      duration: 0.36,
      ease: "power2.out",
    });

    gsap.to(polaroidShadowRef.current, {
      x: 0,
      y: 0,
      scale: 1,
      filter: "blur(11px)",
      duration: 0.36,
      ease: "power2.out",
    });
  };

  // ==========================================================================
  // About Me Biography Sheet Controls (Positioned Directly Below the Polaroid)
  // ==========================================================================
  const toggleAboutPaper = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setIsBioOpen((prev) => {
      const next = !prev;
      if (!next) {
        setIsEditingBio(false);
      } else {
        setEditBioValue(bio || "");
      }
      return next;
    });
  };

  const openAboutPaper = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditBioValue(bio || "");
    setIsBioOpen(true);
  };

  const closeAboutPaper = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setIsBioOpen(false);
    setIsEditingBio(false);
  };

  const handleStartEditBio = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditBioValue(bio || "");
    setIsEditingBio(true);
    setTimeout(() => {
      bioTextareaRef.current?.focus();
    }, 50);
  };

  const handleCancelEditBio = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditBioValue(bio || "");
    setIsEditingBio(false);
  };

  const handleSaveBio = async (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (isSavingBio) return;
    try {
      setIsSavingBio(true);
      const trimmed = editBioValue.trim().slice(0, 500);
      const res: any = await api.profile.update({ bio: trimmed });
      const savedBio =
        res?.usuario && typeof res.usuario.bio === "string"
          ? res.usuario.bio
          : trimmed;
      setBio(savedBio);
      setEditBioValue(savedBio);
      await refreshUser();
      setIsEditingBio(false);
      showToast("Biography saved", "success");
    } catch (err: any) {
      showToast(err.message || "Could not save biography.", "error");
    } finally {
      setIsSavingBio(false);
    }
  };

  // ==========================================================================
  // Polaroid Photograph Upload, Drag-and-Drop & Crop/Repositioning
  // ==========================================================================
  const settlePolaroidForCrop = useCallback(() => {
    if (!polaroidWrapperRef.current || !polaroidShadowRef.current) return;
    gsap.killTweensOf([polaroidWrapperRef.current, polaroidShadowRef.current]);
    gsap.to(polaroidWrapperRef.current, {
      y: 0,
      scale: 1,
      rotation: -2.4,
      duration: 0.2,
      ease: "power2.out",
    });
    gsap.to(polaroidShadowRef.current, {
      x: 0,
      y: 0,
      scale: 1,
      filter: "blur(11px)",
      duration: 0.2,
      ease: "power2.out",
    });
  }, []);

  const clearPendingUpload = useCallback(() => {
    if (pendingObjectUrlRef.current) {
      try {
        URL.revokeObjectURL(pendingObjectUrlRef.current);
      } catch {}
      pendingObjectUrlRef.current = null;
    }
    setPendingUploadFile(null);
  }, []);

  const handlePhotoFile = (file: File) => {
    const validTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!validTypes.includes(file.type)) {
      showToast("Please choose a JPEG, PNG, or WebP photograph.", "error");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast("Photograph must be under 5 MB.", "error");
      return;
    }

    clearPendingUpload();
    const previewUrl = URL.createObjectURL(file);
    pendingObjectUrlRef.current = previewUrl;
    cropSnapshotRef.current = crop;
    setPendingUploadFile(file);
    setPhotoLoadError(false);
    setImageNaturalSize(null);
    setLocalPhotoUrl(previewUrl);
    setCrop(DEFAULT_PROFILE_PHOTO_CROP);
    settlePolaroidForCrop();
    setIsCropMode(true);
  };

  const onFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handlePhotoFile(file);
    e.target.value = "";
  };

  const handleStartAdjustCurrentPhoto = useCallback(() => {
    const currentUrl = photoLoadError ? null : localPhotoUrl || user?.foto_url || null;
    if (!canAdjustCurrentPhoto(currentUrl)) return;
    cropSnapshotRef.current = crop;
    const effectiveDims = imageNaturalSize || frameSize;
    setCrop((prev) => clampCropState(prev, frameSize, effectiveDims));
    settlePolaroidForCrop();
    setIsCropMode(true);
  }, [photoLoadError, localPhotoUrl, user?.foto_url, crop, imageNaturalSize, frameSize, settlePolaroidForCrop]);

  const handlePhotoPointerDown = (e: React.PointerEvent<HTMLImageElement>) => {
    if (!isCropMode || isSavingCrop) return;
    e.preventDefault();
    e.stopPropagation();
    isPanningRef.current = true;
    panStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      startCrop: crop,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePhotoPointerMove = (e: React.PointerEvent<HTMLImageElement>) => {
    if (!isCropMode || !isPanningRef.current || isSavingCrop) return;
    e.preventDefault();
    e.stopPropagation();
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    const effectiveDims = imageNaturalSize || frameSize;
    const nextCrop = panCropStateByDelta(
      panStartRef.current.startCrop,
      dx,
      dy,
      -2.4,
      frameSize,
      effectiveDims
    );
    setCrop(nextCrop);
  };

  const handlePhotoPointerUp = (e: React.PointerEvent<HTMLImageElement>) => {
    if (!isPanningRef.current) return;
    isPanningRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleCancelCrop = () => {
    if (isSavingCrop) return;
    const savedUrl = user?.foto_url || null;
    clearPendingUpload();
    setPhotoLoadError(false);
    setLocalPhotoUrl(savedUrl);
    setCrop(cropSnapshotRef.current);
    setIsCropMode(false);
  };

  const handleConfirmCrop = async () => {
    if (isSavingCrop) return;

    const savedUrl = user?.foto_url || null;
    if (!pendingUploadFile && areCropStatesEqual(crop, cropSnapshotRef.current) && savedUrl) {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(cropStorageKey, JSON.stringify(crop));
      }
      setIsCropMode(false);
      return;
    }

    const img = photoImgRef.current;
    if (!img || !img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
      showToast("Portrait image is still loading. Please try again in a moment.", "error");
      return;
    }

    try {
      setIsSavingCrop(true);
      setIsUploadingPhoto(true);
      const croppedFile = await renderCroppedPhotoFile(img, crop, frameSize, 640);
      const formData = new FormData();
      formData.append("avatar", croppedFile);

      const response: any = await api.profile.uploadAvatar(formData);
      clearPendingUpload();
      const nextUrl = response?.foto_url || savedUrl;
      setPhotoLoadError(false);
      setImageNaturalSize(null);
      setLocalPhotoUrl(nextUrl);
      setCrop(DEFAULT_PROFILE_PHOTO_CROP);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(cropStorageKey, JSON.stringify(DEFAULT_PROFILE_PHOTO_CROP));
      }
      setIsCropMode(false);
      await refreshUser();
      showToast("Portrait saved", "success");
    } catch (err: any) {
      showToast(err?.message || "Could not save cropped portrait.", "error");
    } finally {
      setIsSavingCrop(false);
      setIsUploadingPhoto(false);
    }
  };

  // ==========================================================================
  // Polaroid Name Editing
  // ==========================================================================
  const handleStartEditName = (e: React.MouseEvent) => {
    e.stopPropagation();
    setNameValue(user?.nome || nameValue || "");
    setIsEditingName(true);
    setTimeout(() => {
      nameInputRef.current?.focus();
      nameInputRef.current?.select();
    }, 40);
  };

  const handleSaveName = async () => {
    const trimmed = nameValue.trim();
    if (!trimmed) {
      setNameValue(user?.nome || "");
      setIsEditingName(false);
      return;
    }
    if (trimmed.length < 2) {
      showToast("Name must contain at least 2 characters.", "error");
      setNameValue(user?.nome || "");
      setIsEditingName(false);
      return;
    }
    if (trimmed === user?.nome) {
      setIsEditingName(false);
      return;
    }

    try {
      setIsSavingName(true);
      await api.profile.update({ nome: trimmed });
      await refreshUser();
      showToast("Name saved", "success");
    } catch (err: any) {
      showToast(err.message || "Failed to save name.", "error");
    } finally {
      setIsSavingName(false);
      setIsEditingName(false);
    }
  };

  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSaveName();
    } else if (e.key === "Escape") {
      setNameValue(user?.nome || "");
      setIsEditingName(false);
    }
  };

  const handleSelectDefaultAvatar = async (avatar: DefaultAvatarItem) => {
    try {
      setIsUploadingPhoto(true);
      clearPendingUpload();
      const response = await api.profile.selectDefaultAvatar(avatar.id);
      const nextUrl = response?.foto_url || avatar.url;
      setPhotoLoadError(false);
      setImageNaturalSize(null);
      setLocalPhotoUrl(nextUrl);
      setCrop(DEFAULT_PROFILE_PHOTO_CROP);
      setIsCropMode(false);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(cropStorageKey, JSON.stringify(DEFAULT_PROFILE_PHOTO_CROP));
      }
      await refreshUser();
      showToast("Portrait updated", "success");
    } catch (err: any) {
      showToast(err.message || "Could not update portrait.", "error");
      throw err;
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const activePhotoUrl = photoLoadError ? null : localPhotoUrl || user?.foto_url || null;
  const cropLayout = imageNaturalSize ? computeCropLayout(crop, frameSize, imageNaturalSize) : null;

  useEffect(() => {
    const img = photoImgRef.current;
    if (!activePhotoUrl) {
      setImageNaturalSize(null);
      return;
    }
    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      setImageNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
    } else {
      setImageNaturalSize(null);
    }
  }, [activePhotoUrl]);
  const fullUserName = user?.nome || nameValue || "NAME";
  const polaroidCaptionText = formatPolaroidCaption(fullUserName);

  if (restoringSession) {
    return <AuthSessionLoadingScreen />;
  }

  if (loading || !user) {
    return (
      <main className="desk-page-container" aria-label="Loading desk...">
        <div className="desk-ambient-lighting" aria-hidden="true" />
      </main>
    );
  }

  return (
    <main
      className="desk-page-container"
      aria-label="My Desk — Personal Writing Desk"
    >
      {/* Hidden File Input for Native Photo Upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        style={{ display: "none" }}
        onChange={onFileInputChange}
        aria-hidden="true"
      />

      {/* Portrait Choice & Default Avatar Gallery Modal */}
      <AvatarPickerModal
        isOpen={isAvatarPickerOpen}
        currentPhotoUrl={activePhotoUrl}
        onClose={() => setIsAvatarPickerOpen(false)}
        onChooseUploadFromDevice={() => {
          setPhotoLoadError(false);
          fileInputRef.current?.click();
        }}
        onAdjustCurrentPhoto={handleStartAdjustCurrentPhoto}
        onConfirmDefaultAvatar={handleSelectDefaultAvatar}
      />

      {/* Warm Ambient Overhead Desk Lighting & Vignette */}
      <div className="desk-ambient-lighting" aria-hidden="true" />

      {/* Master Overhead Desk Composition Stage */}
      <div ref={stageRef} className="desk-composition-stage">
        {/* ================================================================
            ZONE 1 (LEFT COLUMN): POLAROID PORTRAIT + ABOUT ME NOTE & PAGE
            - Polaroid photo and editable name caption at top
            - Dedicated "About Me" button directly below the Polaroid
            - Biography manuscript page sliding upward directly underneath
              the Polaroid when clicked
            ================================================================ */}
        <section
          className="desk-personal-column"
          aria-label="Personal portrait and biography"
        >
          <div className="desk-polaroid-anchor">
            <div
              ref={polaroidWrapperRef}
              className="desk-polaroid-wrapper"
              onMouseEnter={handlePolaroidMouseEnter}
              onMouseLeave={handlePolaroidMouseLeave}
              onClick={(e) => {
                e.stopPropagation();
                if (!isEditingName && !isUploadingPhoto && !isCropMode) {
                  setIsAvatarPickerOpen(true);
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingFile(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingFile(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingFile(false);
                const droppedFile = e.dataTransfer.files?.[0];
                if (droppedFile) handlePhotoFile(droppedFile);
              }}
              role="button"
              tabIndex={0}
              aria-label="Polaroid portrait — Click or drag an image to upload your photograph"
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && !isEditingName && !isCropMode) {
                  e.preventDefault();
                  setIsAvatarPickerOpen(true);
                }
              }}
            >
              {/* Independent Physical Shadow beneath the Polaroid */}
              <div ref={polaroidShadowRef} className="desk-polaroid-shadow" aria-hidden="true" />

              {/* Physical Polaroid Card */}
              <div className="desk-polaroid-card">
                {/* Layer 1: Exact Inner Rectangular Photo Window */}
                <div ref={photoWindowRef} className="polaroid-inner-photo-window">
                  {activePhotoUrl ? (
                    <img
                      ref={photoImgRef}
                      src={activePhotoUrl}
                      alt={user?.nome ? `${user.nome} portrait` : "User portrait"}
                      className={`polaroid-user-photo ${cropLayout ? "" : "polaroid-user-photo--fallback"} ${
                        isCropMode ? "is-repositioning" : ""
                      }`}
                      style={
                        cropLayout
                          ? {
                              width: `${cropLayout.displayedWidth}px`,
                              height: `${cropLayout.displayedHeight}px`,
                              transform: `translate(-50%, -50%) translate3d(${cropLayout.tx}px, ${cropLayout.ty}px, 0)`,
                            }
                          : undefined
                      }
                      onLoad={(e) => {
                        const target = e.currentTarget;
                        if (target.naturalWidth > 0 && target.naturalHeight > 0) {
                          setImageNaturalSize({
                            width: target.naturalWidth,
                            height: target.naturalHeight,
                          });
                        }
                      }}
                      onPointerDown={handlePhotoPointerDown}
                      onPointerMove={handlePhotoPointerMove}
                      onPointerUp={handlePhotoPointerUp}
                      onPointerCancel={handlePhotoPointerUp}
                      onError={() => setPhotoLoadError(true)}
                      draggable={false}
                    />
                  ) : (
                    <div className="polaroid-empty-emulsion">
                      <svg
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                        <circle cx="12" cy="13" r="4" />
                      </svg>
                      <span className="polaroid-empty-label">Add Portrait</span>
                    </div>
                  )}

                  {/* Subtle hover pill to adjust crop */}
                  {activePhotoUrl && !isCropMode && (
                    <span
                      className="polaroid-window-hover-pill"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleStartAdjustCurrentPhoto();
                      }}
                      style={{ pointerEvents: "auto" }}
                      title="Reposition or zoom portrait"
                    >
                      Adjust Crop
                    </span>
                  )}

                  {/* Drag-and-drop highlight overlay */}
                  <div
                    className={`polaroid-window-drop-overlay ${
                      isDraggingFile ? "is-active" : ""
                    }`}
                  >
                    <span>Drop Photo</span>
                  </div>

                  {/* Uploading state overlay */}
                  {isUploadingPhoto && (
                    <div className="polaroid-window-drop-overlay is-active">
                      <span>Developing…</span>
                    </div>
                  )}
                </div>

                {/* Layer 2: Aged Polaroid Frame Overlay (Masks all borders cleanly) */}
                <img
                  src="/images/nova-ui/desk-polaroid-frame.png"
                  alt=""
                  className="polaroid-frame-overlay-img"
                  aria-hidden="true"
                  draggable={false}
                />

                {/* Layer 3: Lower White Caption Area with Strict Length Control */}
                <div
                  className="polaroid-caption-zone"
                  onClick={handleStartEditName}
                  title={`${fullUserName} — Click to edit name`}
                >
                  {isEditingName ? (
                    <input
                      ref={nameInputRef}
                      type="text"
                      maxLength={60}
                      value={nameValue}
                      onChange={(e) => setNameValue(e.target.value)}
                      onBlur={handleSaveName}
                      onKeyDown={handleNameKeyDown}
                      disabled={isSavingName}
                      className="polaroid-caption-input"
                      aria-label="Edit profile name"
                      onClick={(e) => e.stopPropagation()}
                    />
                  ) : (
                    <span className="polaroid-caption-name">{polaroidCaptionText}</span>
                  )}
                </div>
              </div>
            </div>

            {/* Floating Reposition & Crop Confirmation Toolbar */}
            {isCropMode && activePhotoUrl && (
              <div
                className="polaroid-crop-toolbar"
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-label="Adjust Polaroid photo crop"
              >
                <h3 className="polaroid-crop-toolbar-title">Position Portrait</h3>
                <p className="polaroid-crop-toolbar-hint">
                  Drag the photograph inside the Polaroid window and adjust zoom.
                </p>
                <div className="polaroid-crop-zoom-row">
                  <span>Zoom</span>
                  <input
                    type="range"
                    min={MIN_CROP_ZOOM}
                    max={MAX_CROP_ZOOM}
                    step={0.02}
                    value={crop.zoom}
                    disabled={isSavingCrop}
                    onChange={(e) => {
                      const nextZoom = parseFloat(e.target.value);
                      const effectiveDims = imageNaturalSize || frameSize;
                      setCrop((prev) => zoomCropState(prev, nextZoom, frameSize, effectiveDims));
                    }}
                    className="polaroid-crop-zoom-slider"
                    aria-label="Photo zoom level"
                  />
                  <span className="polaroid-crop-zoom-value">{Math.round(crop.zoom * 100)}%</span>
                </div>
                <div className="polaroid-crop-actions">
                  <button
                    type="button"
                    className="polaroid-crop-btn secondary"
                    onClick={handleCancelCrop}
                    disabled={isSavingCrop}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="polaroid-crop-btn"
                    onClick={handleConfirmCrop}
                    disabled={isSavingCrop}
                  >
                    {isSavingCrop ? "Saving…" : "Confirm Crop"}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* ==============================================================
              DEDICATED "ABOUT ME" BUTTON — IMMEDIATELY BELOW THE POLAROID
              ============================================================== */}
          <div className="desk-about-under-polaroid">
            <button
              type="button"
              className={`desk-about-note-btn ${isBioOpen ? "is-active" : ""}`}
              onClick={toggleAboutPaper}
              aria-expanded={isBioOpen}
              aria-controls="desk-polaroid-bio-page"
            >
              <span className="desk-about-note-btn__pin" aria-hidden="true" />
              <span className="desk-about-note-btn__ornament" aria-hidden="true">✦</span>
              <span className="desk-about-note-btn__label">About Me</span>
              <span
                className={`desk-about-note-btn__chevron ${isBioOpen ? "is-open" : ""}`}
                aria-hidden="true"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </span>
            </button>

            {/* ============================================================
                BIOGRAPHY PAGE — SLIDES UPWARD DIRECTLY UNDERNEATH POLAROID
                ============================================================ */}
            <div
              id="desk-polaroid-bio-page"
              className={`desk-bio-under-sheet ${isBioOpen ? "is-open" : ""}`}
              role="region"
              aria-label="About Me Biography Page"
              aria-hidden={!isBioOpen}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="desk-bio-paper-surface">
                {/* Top Brass Clip & Stitched Header */}
                <div className="desk-bio-paper-header">
                  <div className="desk-bio-paper-titles">
                    <span className="desk-bio-paper-kicker">PERSONAL NOTE</span>
                    <h2 className="desk-bio-paper-heading">About Me</h2>
                  </div>
                  <button
                    type="button"
                    className="desk-bio-close-btn"
                    onClick={closeAboutPaper}
                    aria-label="Close About Me page"
                    title="Close"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>

                {/* Biography Content: Reading Mode vs. Edit Mode */}
                <div className="desk-bio-paper-body">
                  {!isEditingBio ? (
                    <div className="desk-bio-reading-mode">
                      {bio && bio.trim().length > 0 ? (
                        <p className="desk-bio-content-text">{bio}</p>
                      ) : (
                        <p className="desk-bio-empty-message">
                          Your story begins here. Add a few words about yourself.
                        </p>
                      )}

                      <div className="desk-bio-reading-footer">
                        <span className="desk-bio-author-sign">
                          — {user?.nome || fullUserName}
                        </span>
                        <button
                          type="button"
                          className="desk-bio-edit-trigger"
                          onClick={handleStartEditBio}
                        >
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M12 20h9" />
                            <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                          </svg>
                          <span>Edit</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="desk-bio-edit-mode">
                      <textarea
                        ref={bioTextareaRef}
                        className="desk-bio-textarea"
                        maxLength={500}
                        value={editBioValue}
                        onChange={(e) => setEditBioValue(e.target.value)}
                        placeholder="Your story begins here. Add a few words about yourself…"
                        aria-label="Edit your biography"
                      />
                      <div className="desk-bio-edit-footer">
                        <span className="desk-bio-char-counter">
                          {editBioValue.length} / 500
                        </span>
                        <div className="desk-bio-edit-actions">
                          <button
                            type="button"
                            className="desk-bio-btn-cancel"
                            onClick={handleCancelEditBio}
                            disabled={isSavingBio}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="desk-bio-btn-save"
                            onClick={handleSaveBio}
                            disabled={isSavingBio}
                          >
                            {isSavingBio ? "Saving…" : "Save"}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================
            ZONE 2 (CENTER): HEIRLOOM LEATHER JOURNAL -> /journal & /cover-editor
            Uses the shared DeskJournalObject & JournalCoverSurface renderer matching Journal3D 1:1
            ================================================================ */}
        <div className="desk-journal-column">
          <Link
            ref={journalObjectRef}
            href="/journal"
            className="desk-journal-object"
            aria-label={`Open Journal "${notebookTitle}" — ${notebookPageCount} written pages`}
            onFocus={() => setIsJournalFocused(true)}
            onBlur={() => setIsJournalFocused(false)}
          >
            <DeskJournalObject
              coverDesign={activeCoverDesign}
              coverColorId={notebookColorId}
              restRotationDeg={-1.8}
              parentRotationDeg={0}
              variant="desk"
              animateShadowBlur
              isExternalHover={isJournalFocused}
            />
          </Link>

          <div className="desk-journal-actions">
            <Link
              href={
                activeNotebookId
                  ? `/cover-editor?id=${encodeURIComponent(activeNotebookId)}`
                  : "/cover-editor?create=1&from=my-desk"
              }
              className="desk-edit-cover-btn"
              aria-label={
                activeNotebookId
                  ? `Edit cover for ${notebookTitle}`
                  : "Create your first journal"
              }
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
              </svg>
              <span>{activeNotebookId ? "Edit Cover" : "Create Journal"}</span>
            </Link>
          </div>
        </div>

        {/* ================================================================
            ZONE 3 (RIGHT COLUMN): TODAY'S PROMPT INTERACTIVE FLIP CARD
            - Deterministic daily prompt sourced from prompts.json
            - Placed beside the leather journal as a tactile desk object
            ================================================================ */}
        <section
          ref={dailyPromptColRef}
          className="desk-daily-prompt-column"
          aria-label="Today's journaling prompt"
        >
          <DailyPromptCard />
        </section>

      </div>

      {/* ====================================================================
          FLOATING QUICK NOTES NOTEPAD (BOTTOM-LEFT DESK EDGE)
          ==================================================================== */}
      <QuickNotesPad userId={user?.id ?? null} />

      {/* ====================================================================
          VINTAGE FEEDBACK TOAST
          ==================================================================== */}
      {toast && (
        <div className="desk-toast-banner" role="status" aria-live="polite">
          <span aria-hidden="true">{toast.type === "error" ? "⚠" : "✦"}</span>
          <span>{toast.message}</span>
        </div>
      )}
    </main>
  );
}

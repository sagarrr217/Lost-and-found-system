import React, { useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_FILE_BYTES = 5 * 1024 * 1024;

interface PhotoUploaderProps {
  value: string[];
  onChange: (urls: string[]) => void;
  maxFiles?: number;
  required?: boolean;
  label?: string;
  helperText?: string;
}

export function PhotoUploader({
  value,
  onChange,
  maxFiles = 5,
  required = false,
  label = 'Item Photos',
  helperText = 'Upload clear photos (JPEG, PNG, WebP, up to 5 MB each).',
}: PhotoUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const { showToast } = useToast();

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setValidationError(null);

    const remaining = maxFiles - value.length;
    if (remaining <= 0) {
      const msg = `You can attach up to ${maxFiles} photos per report.`;
      setValidationError(msg);
      showToast({ title: 'Maximum photos reached', description: msg, tone: 'error' });
      return;
    }

    const rawFiles = Array.from(fileList);
    if (rawFiles.length > remaining) {
      const msg = `Only ${remaining} more photo${remaining === 1 ? '' : 's'} allowed (maximum ${maxFiles}).`;
      setValidationError(msg);
      showToast({ title: 'Photo limit exceeded', description: msg, tone: 'error' });
    }

    const candidates = rawFiles.slice(0, remaining);
    const valid: File[] = [];
    for (const file of candidates) {
      const hasValidMime = ALLOWED_IMAGE_TYPES.has(file.type);
      const hasValidExt = !file.type && /\.(jpe?g|png|webp|gif)$/i.test(file.name);
      if (!hasValidMime && !hasValidExt) {
        const msg = `Unsupported file "${file.name}". Please upload JPEG, PNG, WebP, or GIF images.`;
        setValidationError(msg);
        showToast({ title: 'Unsupported image format', description: msg, tone: 'error' });
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        const msg = `"${file.name}" exceeds the 5 MB limit.`;
        setValidationError(msg);
        showToast({ title: 'Image too large', description: msg, tone: 'error' });
        continue;
      }
      valid.push(file);
    }

    if (valid.length === 0) {
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    setUploading(true);
    try {
      const urls = await api.uploadPhotos(valid, 'item-photos');
      onChange([...value, ...urls]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Please select valid image files.';
      setValidationError(msg);
      showToast({ title: 'Photo upload failed', description: msg, tone: 'error' });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const removeAt = (idx: number) => {
    setValidationError(null);
    onChange(value.filter((_, i) => i !== idx));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    void handleFiles(e.dataTransfer.files);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-[var(--text-primary)]">
          {label}
          {required && <span className="ml-1.5 text-xs font-medium text-[var(--text-muted)]">(required)</span>}
        </span>
        <span className="tabular-nums type-caption font-semibold text-[var(--text-muted)]">
          {value.length} / {maxFiles} uploaded
        </span>
      </div>
      <p className="text-sm text-[var(--text-secondary)]">{helperText}</p>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`flex flex-col items-center justify-center gap-2.5 rounded-2xl border-2 border-dashed p-6 text-center transition ${
          isDragging
            ? 'border-[var(--brand-teal)] bg-[var(--brand-teal-soft)]/50'
            : 'border-[var(--border-strong)] bg-[var(--bg-subtle)]/70 hover:border-[var(--brand-teal)]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple={maxFiles > 1}
          aria-label={label}
          className="sr-only"
          onChange={(e) => void handleFiles(e.target.files)}
        />
        {uploading ? (
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--brand-teal)]">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            Uploading photo(s)...
          </div>
        ) : (
          <>
            <ImagePlus className="h-8 w-8 text-[var(--brand-teal)]" aria-hidden="true" />
            <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-[var(--text-secondary)]">
              <button
                type="button"
                disabled={value.length >= maxFiles}
                onClick={() => inputRef.current?.click()}
                className="ui-btn ui-btn-secondary"
              >
                Choose image{maxFiles > 1 ? 's' : ''}
              </button>
              <span>or drag and drop files here</span>
            </div>
          </>
        )}
      </div>

      {validationError && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--btn-danger-outline-border)] bg-[var(--status-lost-bg)] px-4 py-2.5 text-sm font-medium text-[var(--status-lost-fg)]"
        >
          {validationError}
        </div>
      )}

      {value.length > 0 && (
        <div className="grid grid-cols-2 gap-4 pt-2 sm:grid-cols-3">
          {value.map((url, idx) => (
            <div
              key={`${url}-${idx}`}
              className="relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]"
            >
              <img src={url} alt={`Uploaded item ${idx + 1}`} className="aspect-[4/3] w-full object-cover" />
              {idx === 0 && (
                <span className="type-caption absolute left-2 top-2 rounded-lg bg-[#1D1D1F] px-2.5 py-1 font-semibold text-white">
                  Cover
                </span>
              )}
              <button
                type="button"
                onClick={() => removeAt(idx)}
                aria-label={`Remove photo ${idx + 1}`}
                className="ui-icon-btn absolute right-2 top-2 border-0 bg-[#1D1D1F]/90 text-white hover:bg-[var(--btn-danger-bg)] hover:text-white"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

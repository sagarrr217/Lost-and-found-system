import React, { useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';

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
  const { showToast } = useToast();

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const remaining = maxFiles - value.length;
    if (remaining <= 0) {
      showToast({
        title: 'Maximum photos reached',
        description: `You can attach up to ${maxFiles} photos per report.`,
        tone: 'error',
      });
      return;
    }

    const selected = Array.from(fileList).slice(0, remaining);
    setUploading(true);
    try {
      const urls = await api.uploadPhotos(selected, 'item-photos');
      onChange([...value, ...urls]);
    } catch (err) {
      showToast({
        title: 'Photo upload failed',
        description: err instanceof Error ? err.message : 'Please select valid image files.',
        tone: 'error',
      });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const removeAt = (idx: number) => {
    onChange(value.filter((_, i) => i !== idx));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    void handleFiles(e.dataTransfer.files);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-[var(--text-primary)]">
          {label}
          {required && <span className="ml-1.5 text-xs font-medium text-[var(--text-muted)]">(required)</span>}
        </span>
        <span className="text-xs font-semibold text-[var(--text-muted)]">
          {value.length} / {maxFiles} uploaded
        </span>
      </div>
      <p className="text-sm text-[var(--text-secondary)]">{helperText}</p>

      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/60 p-6 text-center transition hover:border-[var(--brand-teal)]"
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple={maxFiles > 1}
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

      {value.length > 0 && (
        <div className="grid grid-cols-2 gap-4 pt-2 sm:grid-cols-3">
          {value.map((url, idx) => (
            <div
              key={`${url}-${idx}`}
              className="relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)]"
            >
              <img src={url} alt={`Uploaded item ${idx + 1}`} className="aspect-[4/3] w-full object-cover" />
              {idx === 0 && (
                <span className="absolute left-2 top-2 rounded-md bg-slate-950/85 px-2 py-1 text-xs font-semibold text-white">
                  Cover
                </span>
              )}
              <button
                type="button"
                onClick={() => removeAt(idx)}
                aria-label={`Remove photo ${idx + 1}`}
                className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-950/80 text-white transition hover:bg-red-600"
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

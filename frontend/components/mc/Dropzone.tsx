"use client";

import { useId, useState } from "react";
import { FileText, Upload } from "lucide-react";
import { snapshotFile, UNREADABLE_FILE } from "@/lib/fileSnapshot";
import { formatBytes, MAX_FILE_MB } from "@/lib/validation";
import { cn } from "@/lib/utils";

interface DropzoneProps {
  file: File | null;
  onFile: (file: File | null) => void;
  /** Called when the phone will not hand over the file's bytes. */
  onError?: (message: string) => void;
  disabled?: boolean;
}

/**
 * PDF picker that also accepts drag-and-drop. A real <input type="file"> sits
 * inside the <label>, so keyboard and screen-reader users get the native picker.
 */
export default function Dropzone({ file, onFile, onError, disabled = false }: DropzoneProps) {
  const id = useId();
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);

  // Copy the file into memory now, so the upload never re-reads it from the phone.
  const take = async (picked: File | null | undefined) => {
    if (!picked) return onFile(null);
    setReading(true);
    try {
      onFile(await snapshotFile(picked));
    } catch {
      onFile(null);
      onError?.(UNREADABLE_FILE);
    } finally {
      setReading(false);
    }
  };

  const onDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    void take(e.dataTransfer.files?.[0]);
  };

  return (
    <label
      htmlFor={id}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        "group relative flex min-h-56 cursor-pointer flex-col items-center justify-center gap-3 border border-dashed p-6 text-center transition-colors",
        dragging ? "border-accent bg-accent/5" : "border-line-strong hover:border-dim",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <input
        id={id}
        type="file"
        accept=".pdf,application/pdf"
        disabled={disabled || reading}
        className="sr-only"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = ""; // so picking the same file again still fires onChange
          void take(picked);
        }}
      />
      {reading ? (
        <p className="text-sm text-dim" role="status">
          Opening your PDF…
        </p>
      ) : file ? (
        <>
          <FileText aria-hidden className="h-8 w-8 text-accent" strokeWidth={1.5} />
          <div>
            <p className="max-w-full break-all text-sm text-ink">{file.name}</p>
            <p className="num mt-1 text-xs text-dim">{formatBytes(file.size)} · click or drop to replace</p>
          </div>
        </>
      ) : (
        <>
          <Upload aria-hidden className="h-8 w-8 text-dim transition-colors group-hover:text-ink" strokeWidth={1.5} />
          <div>
            <p className="text-sm text-ink">
              Drop your resume here or <span className="text-accent underline underline-offset-4">browse</span>
            </p>
            <p className="num mt-1 text-xs text-dim">PDF · max {MAX_FILE_MB} MB · text-based, not a scan</p>
          </div>
        </>
      )}
    </label>
  );
}

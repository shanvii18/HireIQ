"use client";

import { useId, useState } from "react";
import { FileText, Upload } from "lucide-react";
import { formatBytes, MAX_FILE_MB } from "@/lib/validation";
import { cn } from "@/lib/utils";

interface DropzoneProps {
  file: File | null;
  onFile: (file: File | null) => void;
  disabled?: boolean;
}

/**
 * PDF picker that also accepts drag-and-drop. A real <input type="file"> sits
 * inside the <label>, so keyboard and screen-reader users get the native picker.
 */
export default function Dropzone({ file, onFile, disabled = false }: DropzoneProps) {
  const id = useId();
  const [dragging, setDragging] = useState(false);

  const onDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    onFile(e.dataTransfer.files?.[0] ?? null);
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
        disabled={disabled}
        className="sr-only"
        onChange={(e) => onFile(e.target.files?.[0] ?? null)}
      />
      {file ? (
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

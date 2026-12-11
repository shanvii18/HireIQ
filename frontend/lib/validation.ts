/**
 * Client-side checks before an upload. The backend repeats every check
 * (size, PDF magic bytes, JD length), so these exist only to fail fast.
 */

/** Big files are read in the browser (see pdfText.ts), so this can exceed the 4.5 MB request cap. */
export const MAX_FILE_MB = 25;
export const MIN_JD_CHARS = 10;
export const MAX_JD_CHARS = 20000;

/** The parts of a File we look at; a plain object in tests. */
export interface FileLike {
  name: string;
  size: number;
}

/** Returns a message for the first problem found, or null if the input is OK. */
export function validateAnalysisInput(file: FileLike | null, jd: string): string | null {
  if (!file) return "Add your resume as a PDF.";
  if (!file.name.toLowerCase().endsWith(".pdf")) return "Only PDF resumes are supported.";
  if (file.size === 0) return "That PDF is empty.";
  if (file.size > MAX_FILE_MB * 1024 * 1024) return `The PDF must be under ${MAX_FILE_MB} MB.`;
  const text = jd.trim();
  if (text.length < MIN_JD_CHARS) return "Paste the full job description.";
  if (text.length > MAX_JD_CHARS) return `The job description must be under ${MAX_JD_CHARS.toLocaleString("en-US")} characters.`;
  return null;
}

/** "248 KB" / "1.4 MB" for the file readout. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

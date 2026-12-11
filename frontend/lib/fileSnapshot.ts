/**
 * Copy a picked file into memory right away.
 *
 * On Android, Chrome reads a picked file again when the upload starts. If the file
 * came from Drive, WhatsApp or a download whose access has lapsed, that second read
 * fails and fetch throws as if the network were down, although the internet is fine.
 * Reading the bytes once, at pick time, means the upload sends memory, not the file.
 */

export const UNREADABLE_FILE =
  "Your phone didn't let us open that file. Save the PDF to your phone first (for example, download it from Drive or WhatsApp), then choose it again.";

export async function snapshotFile(file: File): Promise<File> {
  const bytes = await file.arrayBuffer();
  return new File([bytes], file.name, { type: file.type || "application/pdf", lastModified: file.lastModified });
}

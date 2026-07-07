const EXTENSION_MIME_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
};

/**
 * Focalboard's file-serving endpoint often reports `application/octet-stream` for images that
 * were uploaded without a stored MIME type (confirmed live: every .png attachment on a real
 * instance came back this way), which MCP clients won't render as an image. Falling back to the
 * file extension is more reliable than trusting the server's Content-Type header here.
 */
export function mimeTypeFromFilename(filename: string): string | undefined {
  const extension = filename.split('.').pop()?.toLowerCase();
  return extension ? EXTENSION_MIME_TYPES[extension] : undefined;
}

import React from 'react';
import { FileText, ExternalLink, Image as ImageIcon, Video } from 'lucide-react';
import { getApiOrigin } from '../api/client';
import type { IncidentAttachmentRecord } from '../types/aura';

function resolveUploadUrl(storagePath: string): string {
  const normalized = storagePath.replace(/\\/g, '/');
  const fileName = normalized.split('/').pop() || normalized;
  return `${getApiOrigin()}/uploads/${encodeURIComponent(fileName)}`;
}

export function AttachmentViewer({ attachments }: { attachments?: IncidentAttachmentRecord[] }) {
  if (!attachments || attachments.length === 0) return null;

  return (
    <div className="space-y-2 pt-2 border-t border-slate-800/40">
      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
        Evidence Attachments ({attachments.length})
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {attachments.map((att) => {
          const url = resolveUploadUrl(att.storagePath);
          const isImage = att.mimeType.startsWith('image/');
          const isVideo = att.mimeType.startsWith('video/');

          return (
            <div
              key={att.id}
              className="rounded-lg border border-slate-700/60 bg-slate-950/60 p-2 text-xs space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-200 truncate">
                  {isImage ? (
                    <ImageIcon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  ) : isVideo ? (
                    <Video className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                  <span className="truncate">{att.fileName}</span>
                </span>
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:underline shrink-0"
                >
                  Open <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              {isImage && (
                <img
                  src={url}
                  alt={att.fileName}
                  className="w-full max-h-36 object-cover rounded border border-slate-800"
                />
              )}
              {isVideo && (
                <video
                  src={url}
                  controls
                  className="w-full max-h-36 rounded border border-slate-800 bg-black"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

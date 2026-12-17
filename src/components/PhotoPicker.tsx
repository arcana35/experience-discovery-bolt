import { useRef, useState } from 'react';
import type { ExperiencePhoto } from '@/types/analysis';
import { fileToExperiencePhoto } from '@/lib/photoUtils';
import { ImagePlus, Trash2 } from 'lucide-react';

interface PhotoPickerProps {
  photo?: ExperiencePhoto;
  onChange: (photo?: ExperiencePhoto) => void;
  compact?: boolean;
}

export default function PhotoPicker({
  photo,
  onChange,
  compact = false,
}: PhotoPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleFile = async (file?: File) => {
    if (!file) return;
    setLoading(true);
    setError('');
    try {
      onChange(await fileToExperiencePhoto(file));
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : '写真を読み込めませんでした。',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          void handleFile(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {photo ? (
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
          <img
            src={photo.dataUrl}
            alt={photo.description || '登録した写真'}
            className={`w-full object-cover ${compact ? 'h-36' : 'max-h-72'}`}
          />
          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="truncate text-xs text-slate-400">
                {photo.name || '写真'}
              </p>
              <button
                type="button"
                onClick={() => onChange(undefined)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs text-rose-300 hover:bg-rose-400/10"
              >
                <Trash2 size={14} /> 写真を削除
              </button>
            </div>
            {!compact && (
              <>
                <label className="block text-xs font-medium text-slate-300">
                  写真の短い説明（任意）
                  <textarea
                    value={photo.description ?? ''}
                    onChange={(event) =>
                      onChange({ ...photo, description: event.target.value })
                    }
                    rows={2}
                    placeholder="どこで、何をしていた写真ですか？"
                    className="mt-1.5 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-300">
                  デモ写真分析の説明（修正できます）
                  <textarea
                    value={photo.aiDescription ?? ''}
                    onChange={(event) =>
                      onChange({ ...photo, aiDescription: event.target.value })
                    }
                    rows={3}
                    className="mt-1.5 w-full rounded-xl border border-violet-400/20 bg-violet-400/5 px-3 py-2 text-sm text-slate-100 focus:border-violet-300/60 focus:outline-none"
                  />
                </label>
                <p className="text-[11px] leading-relaxed text-slate-500">
                  写真は外部へ送信されず、このブラウザ内だけで縮小・保存されます。人物の性格・能力・感情は推測しません。
                </p>
              </>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={loading}
          aria-busy={loading}
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void handleFile(event.dataTransfer.files?.[0]);
          }}
          className={`flex w-full flex-col items-center justify-center rounded-2xl border border-dashed px-4 text-center transition ${
            compact ? 'min-h-32 py-5' : 'min-h-44 py-8'
          } ${
            dragging
              ? 'border-cyan-300 bg-cyan-400/10'
              : 'border-white/15 bg-white/[0.02] hover:border-sky-300/50 hover:bg-sky-400/5 disabled:cursor-wait disabled:opacity-60'
          }`}
        >
          <ImagePlus className="mb-2 text-sky-300" size={26} />
          <span className="text-sm font-medium text-slate-200">
            {loading ? '写真を読み込んでいます…' : '写真をここへ置く'}
          </span>
          <span className="mt-1 text-xs text-slate-500">
            クリックして選ぶこともできます。外部送信はしません。
          </span>
        </button>
      )}
      {error && <p className="mt-2 text-xs text-rose-300">{error}</p>}
    </div>
  );
}

"use client";

import { useCallback, useState } from "react";
import { useDropzone } from "react-dropzone";
import { useRouter, usePathname } from "next/navigation";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { uploadFile } from "@/lib/actions/file.actions";
import { isFileTooLarge, formatBytes } from "@/lib/utils";
import { MAX_FILE_SIZE_BYTES } from "@/lib/constants";

type Status = "uploading" | "failed";

interface UploadItem {
  key: string;
  name: string;
  status: Status;
}

// Derived from the real cap, never hardcoded, so this can never show a
// different number than the server side guard enforces.
const LIMIT_LABEL = formatBytes(MAX_FILE_SIZE_BYTES);

export function FileUploader() {
  const router = useRouter();
  const pathname = usePathname();
  const [items, setItems] = useState<UploadItem[]>([]);

  // The header lives in the root layout, so it stays mounted across route
  // changes and an in-flight upload keeps running regardless. The status
  // chip itself is page-contextual, not a global notification centre, so
  // it is dismissed the moment the visitor navigates rather than bleeding
  // a stale "uploading" row into whatever page they moved to. Adjusted
  // during render rather than in an effect, per React's own guidance for
  // resetting state when a prop changes.
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    setItems([]);
  }

  const onDrop = useCallback(
    async (accepted: File[]) => {
      // Each file tracks its own status by key, so one failure cannot
      // abort or hide the rest of the batch.
      for (const file of accepted) {
        // Runs before any network activity: a client side courtesy check,
        // not the real guard. uploadFile() re-checks server side, which is
        // the one that actually matters.
        if (isFileTooLarge(file.size)) {
          toast.error(`${file.name} is too large. The limit is ${LIMIT_LABEL}.`);
          continue;
        }

        const key = `${file.name}-${Date.now()}-${Math.random()}`;
        setItems((prev) => [...prev, { key, name: file.name, status: "uploading" }]);

        const data = new FormData();
        data.append("file", file);
        const result = await uploadFile(data);

        if (result.ok) {
          router.refresh();
          // Nothing more for this entry to report, so it drops off the
          // list right away instead of lingering in the header.
          setItems((prev) => prev.filter((item) => item.key !== key));
        } else {
          toast.error(result.error);
          setItems((prev) =>
            prev.map((item) =>
              item.key === key ? { ...item, status: "failed" } : item
            )
          );
          // A failure is worth leaving visible for a moment; a success is
          // not, it needs no further attention once it lands.
          setTimeout(() => {
            setItems((prev) => prev.filter((item) => item.key !== key));
          }, 4000);
        }
      }
    },
    [router]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop });

  return (
    <div {...getRootProps()} className="relative">
      <input {...getInputProps()} aria-label="Upload files" />
      <Button type="button" className="gap-2">
        <Upload className="size-4" />
        Upload
      </Button>

      {isDragActive && (
        <div className="bg-bg/90 border-accent fixed inset-0 z-50 flex items-center justify-center border-2 border-dashed">
          <p className="font-display text-3xl">Drop to upload</p>
        </div>
      )}

      {items.length > 0 && (
        <ul className="bg-surface border-border absolute right-0 z-40 mt-2 w-64 space-y-1 rounded-lg border p-3 text-sm">
          {items.map((item) => (
            <li key={item.key} className="flex justify-between gap-2">
              <span className="truncate">{item.name}</span>
              <span
                className={item.status === "failed" ? "text-danger" : "text-muted"}
              >
                {item.status}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

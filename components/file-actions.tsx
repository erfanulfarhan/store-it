"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MoreVertical } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  renameFile,
  updateFileUsers,
  deleteFile,
} from "@/lib/actions/file.actions";
import { parseShareEmails } from "@/lib/utils";
import type { Result } from "@/lib/result";
import type { SlateFile } from "@/types";

type Mode = "rename" | "share" | "delete" | null;

/**
 * Rename, share and delete are owner-only (file.isOwner, a display hint
 * computed server side by comparing the row's accountId to the viewer's
 * own, see lib/appwrite/mappers.ts). A user this file was merely shared
 * with never sees those menu items, only Download and Open. Hiding them
 * here is a UI convenience, not the security boundary: the real gate is
 * Appwrite's row-level update/delete permission, granted to the owner
 * alone at upload time, so a request that somehow reached these actions
 * for a non-owner would still be rejected server side (proved by
 * tests/e2e/file-actions-security.spec.ts).
 */
export function FileActions({ file }: { file: SlateFile }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(null);
  const [name, setName] = useState(file.name);
  const [emails, setEmails] = useState(file.users.join(", "));
  const [pending, setPending] = useState(false);

  function close() {
    setMode(null);
    setPending(false);
  }

  async function run(work: () => Promise<Result<null>>) {
    setPending(true);
    const result = await work();
    setPending(false);
    if (!result.ok) {
      toast.error(result.error);
    } else {
      close();
    }
    // Refreshed either way, not just on success: deleteFile can return
    // ok:false after the row delete already went through (only the
    // bucket-object cleanup failed), and skipping the refresh on that
    // path left a card on screen for a file whose row no longer exists.
    router.refresh();
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Actions for ${file.name}`}
            />
          }
        >
          <MoreVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {file.isOwner && (
            <DropdownMenuItem
              onClick={() => {
                // Reset on open, not just on mount: name/emails are plain
                // useState seeded once, so abandoning an edit and
                // reopening the same file's dialog would otherwise still
                // show the abandoned text rather than the file's current
                // values.
                setName(file.name);
                setMode("rename");
              }}
            >
              Rename
            </DropdownMenuItem>
          )}
          {file.isOwner && (
            <DropdownMenuItem
              onClick={() => {
                setEmails(file.users.join(", "));
                setMode("share");
              }}
            >
              Share
            </DropdownMenuItem>
          )}
          {file.url && (
            <DropdownMenuLinkItem href={file.url} download={file.name}>
              Download
            </DropdownMenuLinkItem>
          )}
          {file.url && (
            <DropdownMenuLinkItem
              href={file.url}
              target="_blank"
              rel="noreferrer"
            >
              Open
            </DropdownMenuLinkItem>
          )}
          {file.isOwner && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => setMode("delete")}
              >
                Delete
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={mode !== null} onOpenChange={(open) => !open && close()}>
        <DialogContent>
          {mode === "rename" && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display">Rename</DialogTitle>
              </DialogHeader>
              <div className="space-y-1.5">
                <Label htmlFor="new-name">New name</Label>
                <Input
                  id="new-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <DialogFooter>
                <Button
                  disabled={pending}
                  onClick={() =>
                    run(() => renameFile({ fileId: file.id, name }))
                  }
                >
                  Save
                </Button>
              </DialogFooter>
            </>
          )}

          {mode === "share" && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display">Share</DialogTitle>
              </DialogHeader>
              <div className="space-y-1.5">
                <Label htmlFor="share-emails">Emails</Label>
                <Input
                  id="share-emails"
                  value={emails}
                  onChange={(e) => setEmails(e.target.value)}
                  placeholder="someone@example.com, other@example.com"
                />
              </div>
              <DialogFooter>
                <Button
                  disabled={pending}
                  onClick={() => {
                    const { valid, invalid } = parseShareEmails(emails);
                    if (invalid.length) {
                      toast.error(`Not valid emails: ${invalid.join(", ")}`);
                      return;
                    }
                    run(() =>
                      updateFileUsers({ fileId: file.id, emails: valid })
                    );
                  }}
                >
                  Share
                </Button>
              </DialogFooter>
            </>
          )}

          {mode === "delete" && (
            <>
              <DialogHeader>
                <DialogTitle className="font-display">
                  Delete {file.name}?
                </DialogTitle>
              </DialogHeader>
              <p className="text-muted text-sm">This cannot be undone.</p>
              <DialogFooter>
                <Button
                  variant="destructive"
                  disabled={pending}
                  onClick={() => run(() => deleteFile({ fileId: file.id }))}
                >
                  Delete
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

import { SignOutButton } from "@/components/sign-out-button";
import { MobileNav } from "@/components/mobile-nav";
import { FileUploader } from "@/components/file-uploader";
import type { SlateUser } from "@/types";

export function Header({ user }: { user: SlateUser }) {
  return (
    <header className="border-border flex items-center justify-between border-b px-6 py-4">
      <MobileNav />
      <div className="flex-1" />
      <div className="flex items-center gap-4">
        <FileUploader />
        <span className="text-muted hidden text-sm sm:block">{user.email}</span>
        <SignOutButton />
      </div>
    </header>
  );
}

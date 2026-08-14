"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/actions/user.actions";

export function SignOutButton() {
  const router = useRouter();

  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label="Sign out"
      onClick={async () => {
        const result = await signOut();
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        router.push("/sign-in");
        router.refresh();
      }}
    >
      <LogOut className="size-4" />
      Sign out
    </Button>
  );
}

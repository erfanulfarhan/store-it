"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { verifyOtp } from "@/lib/actions/user.actions";

export function OtpModal({
  accountId,
  email,
  onClose,
}: {
  accountId: string;
  email: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [otp, setOtp] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onVerify() {
    setPending(true);
    setError(null);
    const result = await verifyOtp({ accountId, otp });
    setPending(false);

    if (!result.ok) {
      setError("That code is invalid or expired. Try again.");
      setOtp("");
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="bg-surface border-border">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">
            Enter the code
          </DialogTitle>
          <DialogDescription className="text-muted">
            We sent six digits to {email}.
          </DialogDescription>
        </DialogHeader>

        <InputOTP maxLength={6} value={otp} onChange={setOtp} aria-label="Code">
          <InputOTPGroup>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <InputOTPSlot key={i} index={i} />
            ))}
          </InputOTPGroup>
        </InputOTP>

        {error && <p className="text-danger text-sm">{error}</p>}

        <Button onClick={onVerify} disabled={pending || otp.length < 6}>
          {pending ? "Verifying" : "Verify"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

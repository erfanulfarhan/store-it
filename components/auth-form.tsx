"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OtpModal } from "@/components/otp-modal";
import { createAccount, signIn } from "@/lib/actions/user.actions";

export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [accountId, setAccountId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const isSignUp = mode === "sign-up";

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    const result = isSignUp
      ? await createAccount({ fullName, email })
      : await signIn({ email });
    setPending(false);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    setAccountId(result.data.accountId);
  }

  return (
    <>
      <form onSubmit={onSubmit} className="w-full max-w-sm space-y-6">
        <div className="space-y-2">
          <h1 className="font-display text-4xl tracking-tight">
            {isSignUp ? "Create an account" : "Sign in"}
          </h1>
          <p className="text-muted text-sm">
            No passwords. We send a six digit code.
          </p>
        </div>

        {isSignUp && (
          <div className="space-y-2">
            <Label htmlFor="fullName">Full name</Label>
            <Input
              id="fullName"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Sending" : "Send code"}
        </Button>

        <p className="text-muted text-sm">
          {isSignUp ? "Already have an account? " : "New here? "}
          <Link
            href={isSignUp ? "/sign-in" : "/sign-up"}
            className="text-accent underline underline-offset-4"
          >
            {isSignUp ? "Sign in" : "Create one"}
          </Link>
        </p>
      </form>

      {accountId && (
        <OtpModal
          accountId={accountId}
          email={email}
          onClose={() => setAccountId(null)}
        />
      )}
    </>
  );
}

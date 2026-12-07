"use client";

import * as React from "react";
import QRCode from "qrcode";
import { Check, Copy, QrCode, Share2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface ShareTripDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripName: string;
  joinCode: string;
  onContinueToTrip?: () => void;
}

export function ShareTripDialog({
  open,
  onOpenChange,
  tripName,
  joinCode,
  onContinueToTrip,
}: ShareTripDialogProps) {
  const [qrDataUrl, setQrDataUrl] = React.useState<string>("");
  const [copied, setCopied] = React.useState<"code" | "link" | null>(null);

  const joinUrl = React.useMemo(() => {
    if (typeof window === "undefined") return `/join/${joinCode}`;
    return `${window.location.origin}/join/${joinCode}`;
  }, [joinCode]);

  React.useEffect(() => {
    if (!open || !joinCode) return;
    QRCode.toDataURL(joinUrl, {
      width: 220,
      margin: 2,
      color: { dark: "#12106B", light: "#FFFFFF" },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(""));
  }, [open, joinCode, joinUrl]);

  const copyText = async (text: string, type: "code" | "link") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(type);
      toast.success(type === "code" ? "Join code copied" : "Invite link copied");
      setTimeout(() => setCopied(null), 2000);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(
    `Join our trip "${tripName}" on TripSplit! Use code ${joinCode} or tap: ${joinUrl}`
  )}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <QrCode className="size-5 text-accent" />
            Invite your group
          </DialogTitle>
          <DialogDescription>
            Share this code or link so friends can join <strong>{tripName}</strong>.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-muted/40 p-4 text-center space-y-2">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Join Code
            </p>
            <div className="flex items-center justify-center gap-2">
              <span className="font-mono text-3xl font-extrabold tracking-[0.22em] text-primary dark:text-accent">
                {joinCode}
              </span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Copy join code"
                onClick={() => copyText(joinCode, "code")}
                className="size-10 rounded-xl"
              >
                {copied === "code" ? (
                  <Check className="size-4 text-success" />
                ) : (
                  <Copy className="size-4" />
                )}
              </Button>
            </div>
          </div>

          {qrDataUrl && (
            <div className="flex justify-center">
              <div className="rounded-xl border border-border bg-white p-3 shadow-xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={qrDataUrl}
                  alt={`QR code to join ${tripName}`}
                  className="size-44"
                />
              </div>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2">
              <span className="text-xs text-muted-foreground truncate flex-1">
                {joinUrl}
              </span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => copyText(joinUrl, "link")}
                className="min-h-9 rounded-lg shrink-0"
              >
                {copied === "link" ? (
                  <>
                    <Check className="size-3.5 mr-1 text-success" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5 mr-1" />
                    Copy Link
                  </>
                )}
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 text-sm font-semibold text-white hover:opacity-90 transition-opacity"
              >
                <Share2 className="size-4" />
                Share on WhatsApp
              </a>
              {onContinueToTrip ? (
                <Button
                  type="button"
                  onClick={onContinueToTrip}
                  className="min-h-11 rounded-xl bg-primary text-primary-foreground"
                >
                  Open Trip
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  className="min-h-11 rounded-xl"
                >
                  Done
                </Button>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

/** SH-17: sign in again after inactivity; data is hidden behind the dialog. */
export function SessionExpiredDialog({
  open,
  title,
  description,
  signInAgainLabel,
  onSignInAgain,
}: {
  open: boolean;
  title: string;
  description: string;
  signInAgainLabel: string;
  onSignInAgain: () => void;
}) {
  return (
    <Dialog open={open}>
      <DialogContent showClose={false} className="backdrop-blur-md">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        <DialogFooter>
          <Button onClick={onSignInAgain}>{signInAgainLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

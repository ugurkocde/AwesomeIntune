"use client";

import { ModalDialog } from "~/components/ModalDialog";
import { RequestSubmitForm } from "./RequestSubmitForm";

interface RequestModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function RequestModal({ isOpen, onClose }: RequestModalProps) {
  if (!isOpen) return null;

  return (
    <ModalDialog
      titleId="idea-form-heading"
      onClose={onClose}
      className="m-auto w-[min(30rem,calc(100%-2rem))] rounded-2xl"
    >
      <div
        className="relative max-h-[85dvh] overflow-y-auto overscroll-contain rounded-2xl p-6 md:p-8"
        style={{
          background: "var(--bg-primary)",
          border: "1px solid var(--border-subtle)",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.5)",
        }}
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 rounded-lg p-2 transition-colors hover:bg-[var(--surface-hover)]"
          style={{ color: "var(--text-tertiary)" }}
          aria-label="Close idea form"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>

        {/* Header */}
        <div className="mb-6 pr-7">
          <h2
            id="idea-form-heading"
            className="font-display text-xl font-bold"
            style={{ color: "var(--text-primary)" }}
          >
            Submit a Tool Idea
          </h2>
          <p
            className="mt-1 text-sm"
            style={{ color: "var(--text-secondary)" }}
          >
            Describe a tool you&apos;d like to see built for the Intune
            community.
          </p>
        </div>

        {/* Form */}
        <RequestSubmitForm isOpen={isOpen} />
      </div>
    </ModalDialog>
  );
}

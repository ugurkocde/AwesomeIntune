"use client";

import { Turnstile, type TurnstileInstance } from "@marsidev/react-turnstile";
import { useRef, useState } from "react";

export function useSubscriptionChallenge() {
  const [token, setToken] = useState("");
  const ref = useRef<TurnstileInstance>(null);
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  function reset() {
    setToken("");
    ref.current?.reset();
  }

  return {
    token,
    reset,
    ready: !siteKey || !!token,
    widget: siteKey ? (
      <Turnstile
        ref={ref}
        siteKey={siteKey}
        options={{ appearance: "interaction-only", size: "compact" }}
        onSuccess={setToken}
        onExpire={() => setToken("")}
        onError={() => setToken("")}
      />
    ) : null,
  };
}

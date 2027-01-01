'use client';

import { useState } from "react";
import Icon from "@/components/ui/Icon";
import Input from "@/components/ui/Input";

// A password box with an eye button to show or hide what's typed. Starts hidden.
function PasswordInput({ className = "", ...props }: any) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input
        {...props}
        type={shown ? "text" : "password"}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className={"pr-12 " + className}
      />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={`${shown ? "Hide" : "Show"} ${(props.placeholder || "password").toLowerCase()}`}
        title={shown ? "Hide" : "Show"}
        className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-muted transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange/40"
      >
        <Icon name={shown ? "eyeOff" : "eye"} />
      </button>
    </div>
  );
}

export default PasswordInput;

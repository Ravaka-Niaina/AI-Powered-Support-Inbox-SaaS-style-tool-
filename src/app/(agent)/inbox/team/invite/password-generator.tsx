"use client";

import { useState } from "react";

const passwordCharacters =
  "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*+-_";

function generateSecurePassword() {
  const passwordLength = 20;
  const maxByte = Math.floor(256 / passwordCharacters.length) * passwordCharacters.length;
  const password: string[] = [];

  while (password.length < passwordLength) {
    const bytes = new Uint8Array(passwordLength - password.length + 8);
    crypto.getRandomValues(bytes);

    for (const byte of bytes) {
      if (byte < maxByte) {
        password.push(passwordCharacters[byte % passwordCharacters.length]);
        if (password.length === passwordLength) {
          break;
        }
      }
    }
  }

  return password.join("");
}

export function PasswordGenerator() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [generated, setGenerated] = useState(false);

  function handleGeneratePassword() {
    if (typeof globalThis.crypto?.getRandomValues !== "function") {
      setError("Password generation is unavailable in this browser.");
      return;
    }

    setPassword(generateSecurePassword());
    setGenerated(true);
    setError("");
  }

  return (
    <div className="invitation-password-field">
      <label htmlFor="invitationPassword">Password</label>
      <div className="invitation-password-control">
        <input
          autoComplete="new-password"
          id="invitationPassword"
          minLength={12}
          name="password"
          onChange={(event) => {
            setPassword(event.currentTarget.value);
            setGenerated(false);
          }}
          required
          type="text"
          value={password}
        />
        <button
          className="invitation-generate-button"
          onClick={handleGeneratePassword}
          type="button"
        >
          Generate password
        </button>
      </div>
      {error ? (
        <p className="invitation-error" role="alert">
          {error}
        </p>
      ) : (
        <p className="invitation-field-help" role="status" aria-live="polite">
          {generated
            ? "A secure 20-character password has been generated."
            : "Use at least 12 characters. Generated passwords are 20 characters."}
        </p>
      )}
    </div>
  );
}

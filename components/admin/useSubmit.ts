"use client";

import { useTransition, type FormEvent } from "react";

/**
 * Submits a form through a useActionState dispatcher without React's
 * automatic form reset, so typed values survive a validation error.
 */
export function useSubmit(dispatch: (fd: FormData) => void) {
  const [, startTransition] = useTransition();
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const fd = new FormData(e.currentTarget, submitter);
    startTransition(() => dispatch(fd));
  };
}

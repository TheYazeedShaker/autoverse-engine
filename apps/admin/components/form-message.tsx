// A form's message under its fields, announced as it appears. Empty, it still holds its live region
// so the announcement isn't lost.

export function FormMessage({ message }: { message: string | null }) {
  return (
    <p role="alert" className="admin-form-error min-h-5 text-sm font-medium">
      {message ?? ""}
    </p>
  );
}

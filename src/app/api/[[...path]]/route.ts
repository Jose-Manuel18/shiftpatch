import { json } from "@/lib/http";

// Any address under /api without its own route, and /api itself, still answers in the error shape (AGENTS.md rule 7).
const notFound = () => json({ error: "Not found" }, 404);

export { notFound as DELETE, notFound as GET, notFound as PATCH, notFound as POST, notFound as PUT };

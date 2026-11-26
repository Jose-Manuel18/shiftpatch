import { json } from "@/lib/http";

// Any /api address without its own route still answers in the error shape (AGENTS.md rule 7).
const notFound = () => json({ error: "Not found" }, 404);

export { notFound as DELETE, notFound as GET, notFound as PATCH, notFound as POST, notFound as PUT };

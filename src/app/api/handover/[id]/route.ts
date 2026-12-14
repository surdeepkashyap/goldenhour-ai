import { NextResponse } from "next/server";
import {
  getHandoverById,
  updateHandover,
  type UpdateHandoverPatch,
} from "@/lib/handover-store";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const handover = getHandoverById(id);
  if (!handover) {
    return NextResponse.json({ error: "Handover not found." }, { status: 404 });
  }
  return NextResponse.json({ handover });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const patch = (await request.json()) as UpdateHandoverPatch;
    const updated = updateHandover(id, patch);

    if (!updated) {
      return NextResponse.json({ error: "Handover not found." }, { status: 404 });
    }

    return NextResponse.json({ handover: updated });
  } catch {
    return NextResponse.json(
      { error: "Failed to update handover." },
      { status: 500 }
    );
  }
}

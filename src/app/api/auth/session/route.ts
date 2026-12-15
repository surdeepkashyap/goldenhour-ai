import { NextResponse } from "next/server";
import {
  ER_SESSION_COOKIE_NAME,
  authenticateRequest,
  issueSignedToken,
  type SessionRole,
} from "@/lib/auth";
import { verifyHospitalPasscodeAsync } from "@/lib/cf-env";
import { HOSPITAL_REGISTRY } from "@/lib/hospitals";

export async function GET(request: Request) {
  const session = await authenticateRequest(request);
  if (!session) {
    return NextResponse.json({ authenticated: false }, { status: 200 });
  }
  return NextResponse.json({
    authenticated: true,
    role: session.role,
    hospitalId: session.hospitalId ?? null,
    caseId: session.caseId ?? null,
    expiresAt: new Date(session.exp).toISOString(),
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      passcode?: string;
      hospitalId?: string;
      role?: SessionRole;
      staffName?: string;
    };

    const requestedHospital = body.hospitalId || "all";
    const validHospital =
      requestedHospital === "all" ||
      HOSPITAL_REGISTRY.some((h) => h.id === requestedHospital);

    if (!validHospital) {
      return NextResponse.json(
        { error: "Unknown hospital facility ID." },
        { status: 400 }
      );
    }

    const passcodeValid = body.passcode
      ? await verifyHospitalPasscodeAsync(requestedHospital, body.passcode)
      : false;
    if (!passcodeValid) {
      return NextResponse.json(
        {
          error:
            "Invalid facility credential for the selected hospital scope.",
        },
        { status: 401 }
      );
    }

    const role: SessionRole =
      body.role === "admin_demo" && requestedHospital === "all"
        ? "admin_demo"
        : "er_staff";

    const staffId =
      body.staffName?.trim().slice(0, 60) ||
      (role === "admin_demo" ? "demo-coordinator" : `er-staff-${requestedHospital}`);

    const token = await issueSignedToken({
      sub: staffId,
      role,
      hospitalId: requestedHospital,
    });

    const response = NextResponse.json({
      authenticated: true,
      role,
      hospitalId: requestedHospital,
      staffId,
      token,
    });

    response.cookies.set(ER_SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 12 * 60 * 60,
    });

    return response;
  } catch {
    return NextResponse.json(
      { error: "Failed to create ER session." },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const response = NextResponse.json({ authenticated: false });
  response.cookies.set(ER_SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ACCESS_COOKIE_NAME, principalFromAccessToken } from "@/lib/server/auth";
import { DishaCommandShell } from "@/components/shell/DishaCommandShell";
import { ProjectDesignClient } from "./project-design-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Project Design | DISHA 6.6",
  description: "Choose the research problem before committing execution. Explicit assumptions, risk gates and human-reviewed plans.",
};

export default async function ProjectDesignPage() {
  const token = (await cookies()).get(ACCESS_COOKIE_NAME)?.value;
  if (!token) redirect("/login?mode=password&returnUrl=%2Fproject-design");
  let principal;
  try {
    principal = principalFromAccessToken(token);
  } catch {
    redirect("/login?mode=password&returnUrl=%2Fproject-design");
  }
  return (
    <DishaCommandShell principal={{ email: principal.email, roles: principal.roles }}>
      <ProjectDesignClient />
    </DishaCommandShell>
  );
}

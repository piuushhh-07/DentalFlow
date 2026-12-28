import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireClinicRole } from "@/features/auth/lib/server-auth";
import {
  ClinicRoleDeniedError,
  ClinicAccessDeniedError,
} from "@/features/auth/lib/authorization";
import { canReadPatientArchive } from "@/features/billing/lib/record-portability";
import { listClinicPatients } from "@/features/patients/lib/patient-repository";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

export default async function PatientArchive({
  params,
  searchParams,
}: {
  params: Promise<{ clinicId: string }>;
  searchParams: Promise<{ page?: string; archived?: string }>;
}) {
  const id = z
    .string()
    .uuid()
    .safeParse((await params).clinicId);
  if (!id.success) notFound();
  let membership;
  try {
    membership = await requireClinicRole(id.data, ["OWNER"], {
      allowUnpaid: true,
    });
  } catch (error) {
    if (
      error instanceof ClinicRoleDeniedError ||
      error instanceof ClinicAccessDeniedError
    )
      notFound();
    throw error;
  }
  if (!(await canReadPatientArchive(prisma, membership))) notFound();
  const search = await searchParams;
  const archived = search.archived === "1";
  const page = z.coerce
    .number()
    .int()
    .positive()
    .max(1000000)
    .catch(1)
    .parse(search.page);
  const { patients, pagination } = await listClinicPatients(
    membership.clinicId,
    "",
    page,
    archived,
  );
  const base = "/clinic/" + membership.clinicId;
  const link = (number: number) =>
    "?archived=" + (archived ? "1" : "0") + "&page=" + number;
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-5 py-10">
      <Link className="underline" href={base + "/billing"}>
        Back to billing
      </Link>
      <h1 className="text-2xl font-semibold">
        {archived ? "Archived" : "Current"} patient records
      </h1>
      <p>
        Read-only owner access. Each JSON download is logged and contains
        sensitive clinical records. Store it securely. Private file contents are
        excluded.
      </p>
      <Link className="underline" href={"?archived=" + (archived ? "0" : "1")}>
        Show {archived ? "current" : "archived"} patients
      </Link>
      <ul className="divide-y">
        {patients.map((patient) => (
          <li
            key={patient.id}
            className="flex flex-wrap items-center justify-between gap-2 py-3"
          >
            <span className="break-all">
              {patient.fullName} · ending {patient.phoneNumber.slice(-4)}
            </span>
            <a
              className="py-2 font-semibold text-teal-800 underline"
              href={base + "/patients/" + patient.id + "/export"}
            >
              Download JSON
            </a>
          </li>
        ))}
      </ul>
      {!patients.length && <p>No records in this list.</p>}
      <nav className="flex gap-5">
        {pagination.hasPreviousPage && (
          <Link className="underline" href={link(pagination.page - 1)}>
            Previous
          </Link>
        )}
        <span>
          Page {pagination.page} of {pagination.totalPages}
        </span>
        {pagination.hasNextPage && (
          <Link className="underline" href={link(pagination.page + 1)}>
            Next
          </Link>
        )}
      </nav>
    </main>
  );
}

import React, { Suspense } from "react";
import ApplicantsClient from "./ApplicantsClient";

export const metadata = { title: "Applicants — NexHire" };

interface Props {
  params: Promise<{ jobId: string }>;
}

export default async function ApplicantsPage({ params }: Props) {
  const { jobId } = await params;

  return (
    <Suspense fallback={<div className="p-6">Loading...</div>}>
      <ApplicantsClient jobId={jobId} />
    </Suspense>
  );
}

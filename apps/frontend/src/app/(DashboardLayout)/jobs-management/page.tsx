import React, { Suspense } from "react";
import JobsManagementClient from "./JobsManagementClient";

export const metadata = { title: "Jobs Management — NexHire" };

export default function JobsManagementPage() {
  return (
    <Suspense fallback={<div className="p-6">Loading...</div>}>
      <JobsManagementClient />
    </Suspense>
  );
}

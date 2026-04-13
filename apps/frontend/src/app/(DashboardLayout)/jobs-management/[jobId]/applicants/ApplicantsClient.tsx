"use client";

import React, { useEffect, useState } from "react";
import { jobsApi, Job, JobApplication } from "@/lib/api";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Icon } from "@iconify/react";

const STATUS_OPTIONS = [
  { value: "applied", label: "Applied" },
  { value: "reviewing", label: "Reviewing" },
  { value: "shortlisted", label: "Shortlisted" },
  { value: "interview_scheduled", label: "Interview Scheduled" },
  { value: "rejected", label: "Rejected" },
  { value: "hired", label: "Hired" },
];

export default function ApplicantsClient({ jobId }: { jobId: string }) {
  const [applicants, setApplicants] = useState<JobApplication[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatingStatus, setUpdatingStatus] = useState<string | null>(null);

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      setError("");
      try {
        // Load job details
        const jobData = await jobsApi.getById(jobId);
        setJob(jobData);

        // Load applicants
        const applicantsData = await jobsApi.getApplications(jobId);
        setApplicants(applicantsData);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Failed to load applicants");
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, [jobId]);

  const handleStatusChange = async (appId: string, newStatus: string) => {
    setUpdatingStatus(appId);
    try {
      await jobsApi.updateApplication(jobId, appId, newStatus);
      setApplicants((prev) =>
        prev.map((app) =>
          app.id === appId ? { ...app, status: newStatus } : app
        )
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update application");
    } finally {
      setUpdatingStatus(null);
    }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, string> = {
      applied: "bg-blue-200 text-blue-800",
      reviewing: "bg-yellow-200 text-yellow-800",
      shortlisted: "bg-purple-200 text-purple-800",
      interview_scheduled: "bg-indigo-200 text-indigo-800",
      rejected: "bg-red-200 text-red-800",
      hired: "bg-green-200 text-green-800",
    };
    return variants[status] || "bg-gray-200 text-gray-800";
  };

  const formatDate = (date: string) => {
    return new Date(date).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const formatStatusLabel = (status: string) => {
    return STATUS_OPTIONS.find((opt) => opt.value === status)?.label || status;
  };

  if (loading) {
    return (
      <div className="p-6">
        <div className="flex items-center justify-center h-96">
          <p className="text-darklink">Loading applicants...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Breadcrumb */}
      <div className="mb-6">
        <Link href="/jobs-management" className="text-primary hover:underline text-sm">
          ← Back to Jobs
        </Link>
      </div>

      {/* Job Header */}
      {job && (
        <div className="rounded-xl border border-ld bg-white dark:bg-darkgray p-6 mb-6">
          <h1 className="text-2xl font-bold">{job.title}</h1>
          <p className="text-darklink mt-2">
            {job.organisation.tradingName || job.organisation.legalName}
          </p>
        </div>
      )}

      {error && (
        <div className="mb-4 p-4 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 rounded-lg border border-red-200 dark:border-red-700">
          {error}
        </div>
      )}

      {applicants.length === 0 ? (
        <div className="rounded-xl border border-ld bg-white dark:bg-darkgray p-12 text-center">
          <Icon icon="solar:document-text-line-duotone" className="w-16 h-16 mx-auto text-darklink/40 mb-4" />
          <p className="text-darklink">No applications yet</p>
        </div>
      ) : (
        <div className="rounded-xl border border-ld bg-white dark:bg-darkgray overflow-hidden">
          <Table>
            <TableHeader className="bg-gray-50 dark:bg-darkgray/50">
              <TableRow className="border-b border-ld">
                <TableHead className="text-darklink">Applicant</TableHead>
                <TableHead className="text-darklink">Email</TableHead>
                <TableHead className="text-darklink">Phone</TableHead>
                <TableHead className="text-darklink">Location</TableHead>
                <TableHead className="text-darklink">Status</TableHead>
                <TableHead className="text-darklink">Applied</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-ld">
              {applicants.map((app) => (
                <TableRow key={app.id} className="hover:bg-gray-50 dark:hover:bg-darkgray/50">
                  <TableCell className="text-ld">
                    <div className="flex items-center gap-3">
                      {app.applicant.profileImage ? (
                        <img
                          src={app.applicant.profileImage}
                          alt={app.applicant.name}
                          className="w-8 h-8 rounded-full"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-xs font-semibold text-primary">
                          {app.applicant.name.charAt(0)}
                        </div>
                      )}
                      <span className="font-medium">{app.applicant.name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-ld">
                    <a href={`mailto:${app.applicant.email}`} className="text-primary hover:underline">
                      {app.applicant.email}
                    </a>
                  </TableCell>
                  <TableCell className="text-darklink">{app.applicant.phone || "-"}</TableCell>
                  <TableCell className="text-darklink">{app.applicant.location || "-"}</TableCell>
                  <TableCell>
                    <Select
                      value={app.status}
                      onValueChange={(newStatus) =>
                        handleStatusChange(app.id, newStatus)
                      }
                      disabled={updatingStatus === app.id}
                    >
                      <SelectTrigger className="w-[150px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {STATUS_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell className="text-sm text-darklink">
                    {formatDate(app.appliedAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      {app.resumeUrl && (
                        <a href={app.resumeUrl} target="_blank" rel="noopener noreferrer">
                          <Button variant="outline" size="sm">
                            <Icon icon="solar:document-text-line-duotone" className="w-4 h-4" />
                          </Button>
                        </a>
                      )}
                      {app.coverLetter && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => alert(app.coverLetter)}
                          title="View Cover Letter"
                        >
                          <Icon icon="solar:chat-line-duotone" className="w-4 h-4" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

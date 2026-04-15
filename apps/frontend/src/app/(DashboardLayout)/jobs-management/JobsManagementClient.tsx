"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import { jobsApi, organisationsApi, type Job, type Organisation, type CreateJobBody } from "@/lib/api";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@iconify/react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useForm } from "react-hook-form";

type JobFormValues = {
  title: string;
  description: string;
  requirements: string;
  responsibilities: string;
  skills: string;
  experienceLevel: string;
  employmentType: string;
  locationType: string;
  location: string;
  salaryMin: string;
  salaryMax: string;
  salaryCurrency: string;
  status: string;
};

const selectClass = "form-control w-full border rounded-lg px-3 py-2 text-sm bg-white dark:bg-darkgray border-border";

export default function JobsManagementClient() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [orgs, setOrgs] = useState<Organisation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [jobDeleteConfirm, setJobDeleteConfirm] = useState<string | null>(null);
  const [orgFilter, setOrgFilter] = useState<string>("all");

  // Job form states
  const [showJobModal, setShowJobModal] = useState(false);
  const [jobSaving, setJobSaving] = useState(false);
  const [jobError, setJobError] = useState("");
  const [editingJob, setEditingJob] = useState<Job | null>(null);
  const [selectedOrgId, setSelectedOrgId] = useState<string>("");
  const submitting = useRef(false);

  const { register, handleSubmit, reset, formState: { errors } } = useForm<JobFormValues>({
    defaultValues: { status: "open", salaryCurrency: "USD", locationType: "onsite" },
  });

  const loadJobs = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const myOrgs = await organisationsApi.getMine();

      // Get full org details (including status) for each org
      const fullOrgs = await Promise.all(
        myOrgs.map((org) => organisationsApi.getOne(org.id))
      );
      setOrgs(fullOrgs);

      const allJobs: Job[] = [];
      for (const org of myOrgs) {
        try {
          const jobsForOrg = await jobsApi.getByOrg(org.id);
          allJobs.push(...jobsForOrg);
        } catch {
          // Silently skip if org admin fails
        }
      }

      setJobs(allJobs);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load jobs");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleDeleteJob = async (jobId: string) => {
    try {
      await jobsApi.delete(jobId);
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
      setJobDeleteConfirm(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to delete job");
    }
  };

  const handleJobStatusToggle = async (job: Job, newStatus: string) => {
    // Check if trying to publish and org is pending
    if (newStatus === "open") {
      const jobOrg = orgs.find((o) => o.id === job.organisationId);
      if (jobOrg && jobOrg.status !== "active") {
        setError("Your organisation must be approved before publishing jobs");
        return;
      }
    }

    try {
      await jobsApi.updateStatus(job.id, newStatus);
      setJobs((prev) =>
        prev.map((j) => (j.id === job.id ? { ...j, status: newStatus as any } : j))
      );
      setError("");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update job status");
    }
  };

  const copyPublicLink = (token: string) => {
    const link = `${window.location.origin}/jobs/${token}`;
    navigator.clipboard.writeText(link);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 2000);
  };

  const openCreateJobModal = () => {
    if (orgs.length === 0) {
      setError("No organizations found. Please create an organization first.");
      return;
    }
    setEditingJob(null);
    setSelectedOrgId(orgs[0].id);
    reset({ status: "open", salaryCurrency: "USD", locationType: "onsite" });
    setJobError("");
    setShowJobModal(true);
  };

  const onJobSubmit = async (values: JobFormValues) => {
    if (submitting.current) return;
    if (!selectedOrgId) {
      setJobError("Please select an organization");
      return;
    }

    submitting.current = true;
    setJobSaving(true);
    setJobError("");
    try {
      const skillsArray = values.skills
        ? values.skills.split(",").map((s) => s.trim()).filter(Boolean)
        : [];

      const payload: CreateJobBody = {
        organisationId: selectedOrgId,
        title: values.title,
        description: values.description,
        requirements: values.requirements || undefined,
        responsibilities: values.responsibilities || undefined,
        skills: skillsArray,
        experienceLevel: values.experienceLevel || undefined,
        employmentType: values.employmentType || undefined,
        locationType: values.locationType || undefined,
        location: values.location || undefined,
        salaryMin: values.salaryMin ? Number(values.salaryMin) : undefined,
        salaryMax: values.salaryMax ? Number(values.salaryMax) : undefined,
        salaryCurrency: values.salaryCurrency || undefined,
        status: orgs.find((o) => o.id === selectedOrgId)?.status === "active" ? "open" : "draft",
      };

      if (editingJob) {
        await jobsApi.update(editingJob.id, payload);
      } else {
        await jobsApi.create(payload);
      }

      setShowJobModal(false);
      loadJobs();
    } catch (err: unknown) {
      setJobError(err instanceof Error ? err.message : "Failed to save job");
    } finally {
      setJobSaving(false);
      submitting.current = false;
    }
  };

  // Group orgs by status for concise summaries
  const pendingOrgs = orgs.filter((o) => o.status === "pending");
  const approvedOrgs = orgs.filter((o) => o.status === "active");
  const hasPendingOrg = pendingOrgs.length > 0;
  const hasApprovedOrg = approvedOrgs.length > 0;
  const orgDisplayName = (o: Organisation) => o.tradingName || o.legalName;

  // Filter jobs by selected organisation
  const filteredJobs = orgFilter === "all" ? jobs : jobs.filter((j) => j.organisationId === orgFilter);

  // Count jobs per organisation for dropdown labels
  const jobCountPerOrg = orgs.reduce<Record<string, number>>((acc, org) => {
    acc[org.id] = jobs.filter((j) => j.organisationId === org.id).length;
    return acc;
  }, {});

  return (
    <div className="max-w-4xl mx-auto">
      {/* Header */}
      <div className="rounded-xl border border-ld bg-white dark:bg-darkgray p-6 mb-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-xl bg-primary/10 flex items-center justify-center">
              <Icon icon="solar:case-round-line-duotone" className="text-3xl text-primary" />
            </div>
            <div>
              <h4 className="text-xl font-bold">My Jobs</h4>
              <p className="text-sm text-darklink mt-1">Manage all your job postings</p>
            </div>
          </div>
          <Button onClick={openCreateJobModal} className="gap-2 rounded-full px-5">
            <Icon icon="solar:add-circle-line-duotone" className="text-base" />
            Create Job
          </Button>
        </div>
      </div>

      {/* Pending Orgs Warning - ONE banner with all pending org names */}
      {hasPendingOrg && (
        <div className="mb-6 rounded-xl border border-yellow-200 bg-yellow-50 dark:bg-yellow-900/20 p-5 flex items-start gap-3">
          <Icon icon="solar:info-circle-line-duotone" className="text-xl text-yellow-600 dark:text-yellow-400 flex-shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <h4 className="font-semibold text-yellow-900 dark:text-yellow-100 mb-1">
              {pendingOrgs.length === 1
                ? "1 Organisation Awaiting Approval"
                : `${pendingOrgs.length} Organisations Awaiting Approval`}
            </h4>
            <p className="text-sm text-yellow-800 dark:text-yellow-200 mb-2">
              The following {pendingOrgs.length === 1 ? "organisation is" : "organisations are"} under platform admin review. You can only publish jobs once approved:
            </p>
            <div className="flex flex-wrap gap-2">
              {pendingOrgs.map((org) => (
                <Link
                  key={org.id}
                  href={`/organisations/${org.id}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-yellow-100 dark:bg-yellow-900/40 border border-yellow-300 text-xs font-medium text-yellow-900 dark:text-yellow-100 hover:bg-yellow-200 dark:hover:bg-yellow-900/60 transition-colors"
                >
                  <Icon icon="solar:buildings-2-line-duotone" className="text-sm" />
                  {orgDisplayName(org)}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Approved Orgs Success Banner - ONE banner with all active org names */}
      {hasApprovedOrg && (
        <div className="mb-6 rounded-xl border border-green-200 bg-green-50 dark:bg-green-900/20 p-5 flex items-start gap-3">
          <Icon icon="solar:check-circle-line-duotone" className="text-xl text-green-600 dark:text-green-400 flex-shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <h4 className="font-semibold text-green-900 dark:text-green-100 mb-1">
              {approvedOrgs.length === 1
                ? "1 Organisation Active"
                : `${approvedOrgs.length} Organisations Active`}
            </h4>
            <p className="text-sm text-green-800 dark:text-green-200 mb-2">
              You can post and publish jobs for:
            </p>
            <div className="flex flex-wrap gap-2">
              {approvedOrgs.map((org) => (
                <Link
                  key={org.id}
                  href={`/organisations/${org.id}`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-green-100 dark:bg-green-900/40 border border-green-300 text-xs font-medium text-green-900 dark:text-green-100 hover:bg-green-200 dark:hover:bg-green-900/60 transition-colors"
                >
                  <Icon icon="solar:buildings-2-line-duotone" className="text-sm" />
                  {orgDisplayName(org)}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {error && (
        <p className="mb-4 text-sm text-red-500 bg-red-50 border border-red-100 rounded-lg px-4 py-3">{error}</p>
      )}

      {/* Organisation Filter */}
      {!loading && jobs.length > 0 && orgs.length > 1 && (
        <div className="mb-4 flex items-center gap-3 flex-wrap">
          <Label className="text-sm font-medium">Filter by Organisation:</Label>
          <select
            value={orgFilter}
            onChange={(e) => setOrgFilter(e.target.value)}
            className={`${selectClass} max-w-xs`}
          >
            <option value="all">All Organisations ({jobs.length})</option>
            {orgs.map((org) => (
              <option key={org.id} value={org.id}>
                {org.tradingName || org.legalName} ({jobCountPerOrg[org.id] || 0})
              </option>
            ))}
          </select>
          {orgFilter !== "all" && (
            <Button
              variant="outline"
              className="rounded-full px-4 py-1 text-xs h-auto"
              onClick={() => setOrgFilter("all")}
            >
              <Icon icon="solar:close-circle-line-duotone" className="mr-1" />
              Clear Filter
            </Button>
          )}
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center h-40 text-sm text-darklink rounded-xl border border-ld bg-white dark:bg-darkgray p-12">
          Loading jobs...
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-xl border border-ld bg-white dark:bg-darkgray p-12 text-center">
          <Icon icon="solar:case-round-line-duotone" className="text-4xl text-darklink mx-auto mb-3" />
          <p className="text-sm text-darklink font-medium">No job postings yet</p>
          <p className="text-xs text-darklink mt-1">Create your first job posting to start receiving applications.</p>
        </div>
      ) : filteredJobs.length === 0 ? (
        <div className="rounded-xl border border-ld bg-white dark:bg-darkgray p-12 text-center">
          <Icon icon="solar:filter-line-duotone" className="text-4xl text-darklink mx-auto mb-3" />
          <p className="text-sm text-darklink font-medium">No jobs match the selected filter</p>
          <p className="text-xs text-darklink mt-1">Try selecting a different organisation or clear the filter.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-ld bg-white dark:bg-darkgray overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-darkgray border-b border-ld">
                <tr>
                  <th className="text-left px-5 py-3 font-medium text-darklink">Job Title</th>
                  <th className="text-left px-5 py-3 font-medium text-darklink">Organisation</th>
                  <th className="text-left px-5 py-3 font-medium text-darklink">Type</th>
                  <th className="text-left px-5 py-3 font-medium text-darklink">Status</th>
                  <th className="text-left px-5 py-3 font-medium text-darklink">Applications</th>
                  <th className="text-left px-5 py-3 font-medium text-darklink">Posted</th>
                  <th className="px-5 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ld">
                {filteredJobs.map((job) => (
                  <tr key={job.id} className="hover:bg-gray-50 dark:hover:bg-darkgray/50">
                    <td className="px-5 py-3">
                      <p className="font-medium">{job.title}</p>
                      {job.location && (
                        <p className="text-xs text-darklink mt-0.5">
                          <Icon icon="solar:map-point-line-duotone" className="inline mr-1" />
                          {job.location}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                          {job.organisation.logoUrl ? (
                            <img src={job.organisation.logoUrl} alt="" className="w-7 h-7 rounded-md object-cover" />
                          ) : (
                            <Icon icon="solar:buildings-2-line-duotone" className="text-base text-primary" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <Link
                            href={`/organisations/${job.organisationId}`}
                            className="text-sm font-medium hover:text-primary hover:underline truncate block"
                          >
                            {job.organisation.tradingName || job.organisation.legalName}
                          </Link>
                          {job.organisation.tradingName && (
                            <p className="text-xs text-darklink truncate">{job.organisation.legalName}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex flex-col gap-1">
                        {job.employmentType && (
                          <span className="text-xs capitalize text-darklink">{job.employmentType.replace("-", " ")}</span>
                        )}
                        {job.locationType && (
                          <span className="text-xs capitalize text-darklink">{job.locationType}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <Badge
                        variant="outline"
                        className={`capitalize text-xs ${
                          job.status === "open"
                            ? "bg-green-100 text-green-700 border-green-300"
                            : job.status === "draft"
                            ? "bg-yellow-100 text-yellow-700 border-yellow-300"
                            : "bg-gray-100 text-gray-700 border-gray-300"
                        }`}
                      >
                        {job.status === "draft" ? "Draft (Private)" : job.status === "open" ? "Published" : "Closed"}
                      </Badge>
                    </td>
                    <td className="px-5 py-3">
                      <Link
                        href={`/jobs-management/${job.id}/applicants`}
                        className="text-sm font-medium text-primary hover:underline"
                      >
                        {job.applicationCount}
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-xs text-darklink">
                      {new Date(job.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2 justify-end">
                        {/* Copy link - only for open jobs */}
                        <button
                          onClick={() => copyPublicLink(job.publicToken)}
                          disabled={job.status !== "open"}
                          className={`transition-colors ${
                            job.status === "open"
                              ? "text-darklink hover:text-primary"
                              : "text-gray-300 cursor-not-allowed"
                          }`}
                          title={job.status === "open" ? "Copy public link" : "Publish job first to copy link"}
                        >
                          <Icon
                            icon={copiedToken === job.publicToken ? "solar:check-circle-line-duotone" : "solar:copy-line-duotone"}
                            className="text-lg"
                          />
                        </button>
                        {/* Edit */}
                        <Link href={`/organisations/${job.organisationId}?tab=jobs&editJob=${job.id}`}>
                          <button
                            className="text-darklink hover:text-primary transition-colors"
                            title="Edit job"
                          >
                            <Icon icon="solar:pen-line-duotone" className="text-lg" />
                          </button>
                        </Link>
                        {/* Publish / Close job */}
                        {job.status === "draft" ? (
                          <button
                            onClick={() => handleJobStatusToggle(job, "open")}
                            disabled={hasPendingOrg}
                            className={`transition-colors ${
                              hasPendingOrg
                                ? "text-gray-300 cursor-not-allowed"
                                : "text-blue-500 hover:text-blue-700"
                            }`}
                            title={hasPendingOrg ? "Organization must be approved first" : "Publish job"}
                          >
                            <Icon icon="solar:upload-square-line-duotone" className="text-lg" />
                          </button>
                        ) : (
                          <button
                            onClick={() => handleJobStatusToggle(job, "closed")}
                            className="transition-colors text-orange-400 hover:text-orange-600"
                            title="Close job"
                          >
                            <Icon icon="solar:close-circle-line-duotone" className="text-lg" />
                          </button>
                        )}
                        {/* Delete */}
                        <button
                          onClick={() => setJobDeleteConfirm(job.id)}
                          className="text-red-400 hover:text-red-600 transition-colors"
                          title="Delete job"
                        >
                          <Icon icon="solar:trash-bin-minimalistic-line-duotone" className="text-lg" />
                        </button>
                      </div>
                      {/* Delete confirm inline */}
                      {jobDeleteConfirm === job.id && (
                        <div className="mt-2 p-3 bg-red-50 border border-red-200 rounded-lg text-xs">
                          <p className="text-red-700 mb-2">Delete this job?</p>
                          <div className="flex gap-2">
                            <button
                              onClick={() => setJobDeleteConfirm(null)}
                              className="px-3 py-1 rounded border border-border bg-white text-darklink hover:bg-gray-50"
                            >
                              Cancel
                            </button>
                            <button
                              onClick={() => handleDeleteJob(job.id)}
                              className="px-3 py-1 rounded bg-red-500 text-white hover:bg-red-600"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Job Create/Edit Modal */}
      <Dialog open={showJobModal} onOpenChange={(open) => { if (!open) setShowJobModal(false); }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingJob ? "Edit Job Posting" : "Create Job Posting"}</DialogTitle>
          </DialogHeader>

          {jobError && (
            <p className="text-sm text-red-500 bg-red-50 border border-red-100 rounded-lg px-4 py-3">{jobError}</p>
          )}

          <form onSubmit={handleSubmit(onJobSubmit)} className="space-y-4 mt-2">
            {/* Organization Selection */}
            <div>
              <Label className="mb-2 block">Organization <span className="text-red-500">*</span></Label>
              <select
                value={selectedOrgId}
                onChange={(e) => setSelectedOrgId(e.target.value)}
                className={selectClass}
              >
                <option value="">Select organization</option>
                {orgs.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.legalName}
                  </option>
                ))}
              </select>
            </div>

            {/* Title */}
            <div>
              <Label className="mb-2 block">Job Title <span className="text-red-500">*</span></Label>
              <Input
                {...register("title", { required: "Job title is required" })}
                className={`form-control ${errors.title ? "border-red-400" : ""}`}
                placeholder="e.g. Senior Software Engineer"
              />
              {errors.title && <p className="text-red-500 text-xs mt-1">{errors.title.message}</p>}
            </div>

            {/* Employment Type + Work Type */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="mb-2 block">Employment Type</Label>
                <select {...register("employmentType")} className={selectClass}>
                  <option value="">Select type</option>
                  <option value="full-time">Full-time</option>
                  <option value="part-time">Part-time</option>
                  <option value="contract">Contract</option>
                  <option value="internship">Internship</option>
                </select>
              </div>
              <div>
                <Label className="mb-2 block">Work Type</Label>
                <select {...register("locationType")} className={selectClass}>
                  <option value="onsite">Onsite</option>
                  <option value="remote">Remote</option>
                  <option value="hybrid">Hybrid</option>
                </select>
              </div>
            </div>

            {/* Experience Level + Location */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="mb-2 block">Experience Level</Label>
                <select {...register("experienceLevel")} className={selectClass}>
                  <option value="">Select level</option>
                  <option value="entry">Entry Level</option>
                  <option value="mid">Mid Level</option>
                  <option value="senior">Senior</option>
                  <option value="executive">Executive</option>
                </select>
              </div>
              <div>
                <Label className="mb-2 block">Location</Label>
                <Input
                  {...register("location")}
                  className="form-control"
                  placeholder="e.g. Lahore, Pakistan"
                />
              </div>
            </div>

            {/* Salary */}
            <div className="grid grid-cols-3 gap-4">
              <div>
                <Label className="mb-2 block">Salary Min</Label>
                <Input
                  {...register("salaryMin")}
                  type="number"
                  className="form-control"
                  placeholder="e.g. 50000"
                />
              </div>
              <div>
                <Label className="mb-2 block">Salary Max</Label>
                <Input
                  {...register("salaryMax")}
                  type="number"
                  className="form-control"
                  placeholder="e.g. 80000"
                />
              </div>
              <div>
                <Label className="mb-2 block">Currency</Label>
                <select {...register("salaryCurrency")} className={selectClass}>
                  <option value="USD">USD</option>
                  <option value="PKR">PKR</option>
                  <option value="EUR">EUR</option>
                  <option value="GBP">GBP</option>
                  <option value="AED">AED</option>
                </select>
              </div>
            </div>

            {/* Skills */}
            <div>
              <Label className="mb-2 block">Required Skills</Label>
              <Input
                {...register("skills")}
                className="form-control"
                placeholder="e.g. React, Node.js, PostgreSQL (comma-separated)"
              />
              <p className="text-xs text-darklink mt-1">Enter skills separated by commas</p>
            </div>

            {/* Description */}
            <div>
              <Label className="mb-2 block">Job Description <span className="text-red-500">*</span></Label>
              <textarea
                {...register("description", { required: "Description is required" })}
                className={`form-control w-full border rounded-lg px-3 py-2 text-sm bg-white dark:bg-darkgray border-border resize-none ${errors.description ? "border-red-400" : ""}`}
                rows={5}
                placeholder="Describe the role, team, and what the candidate will be doing..."
              />
              {errors.description && <p className="text-red-500 text-xs mt-1">{errors.description.message}</p>}
            </div>

            {/* Requirements */}
            <div>
              <Label className="mb-2 block">Requirements</Label>
              <textarea
                {...register("requirements")}
                className="form-control w-full border rounded-lg px-3 py-2 text-sm bg-white dark:bg-darkgray border-border resize-none"
                rows={4}
                placeholder="List the requirements, qualifications, and must-haves..."
              />
            </div>

            {/* Responsibilities */}
            <div>
              <Label className="mb-2 block">Responsibilities</Label>
              <textarea
                {...register("responsibilities")}
                className="form-control w-full border rounded-lg px-3 py-2 text-sm bg-white dark:bg-darkgray border-border resize-none"
                rows={4}
                placeholder="List the key responsibilities of this role..."
              />
            </div>

            {/* Actions */}
            <div className="flex justify-end gap-3 pt-2">
              <Button type="button" variant="outline" onClick={() => setShowJobModal(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={jobSaving} className="rounded-full px-6">
                {jobSaving ? (editingJob ? "Saving..." : "Creating...") : (editingJob ? "Save Changes" : "Create Job")}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

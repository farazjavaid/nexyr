import { Injectable, BadRequestException, NotFoundException, ForbiddenException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../db/prisma.service';
import { MailService } from '../lib/mail.service';
import { CreateOrgDto } from './dto/create-org.dto';

const ALLOWED_ORG_TYPES = ['company', 'startup', 'enterprise', 'ngo', 'government', 'other'];
const ALLOWED_EMPLOYEE_RANGES = ['1-10', '11-50', '51-200', '201-500', '501-1000', '1000+'];
const URL_REGEX = /^https?:\/\/[^\s]+\.[^\s]+$/i;
const COUNTRY_CODE_REGEX = /^[A-Za-z]{2}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_INVITE_ROLES = ['client', 'interviewer'];

@Injectable()
export class OrganisationsService {
  constructor(
    private prisma: PrismaService,
    private mail: MailService,
  ) {}

  private validateCreateOrgInput(data: CreateOrgDto) {
    // ─── Required: legalName ─────────────────────────────────────────────
    if (!data.legalName || typeof data.legalName !== 'string' || !data.legalName.trim()) {
      throw new BadRequestException('Legal name is required');
    }
    const legalName = data.legalName.trim();
    if (legalName.length < 2) {
      throw new BadRequestException('Legal name must be at least 2 characters');
    }
    if (legalName.length > 100) {
      throw new BadRequestException('Legal name must not exceed 100 characters');
    }

    // ─── Required: organisationType ──────────────────────────────────────
    if (!data.organisationType || typeof data.organisationType !== 'string') {
      throw new BadRequestException('Organisation type is required');
    }
    if (!ALLOWED_ORG_TYPES.includes(data.organisationType)) {
      throw new BadRequestException(
        `Organisation type must be one of: ${ALLOWED_ORG_TYPES.join(', ')}`,
      );
    }

    // ─── Optional: tradingName ───────────────────────────────────────────
    if (data.tradingName !== undefined && data.tradingName !== null && data.tradingName !== '') {
      if (typeof data.tradingName !== 'string') {
        throw new BadRequestException('Trading name must be a string');
      }
      if (data.tradingName.trim().length > 100) {
        throw new BadRequestException('Trading name must not exceed 100 characters');
      }
    }

    // ─── Optional: industry ──────────────────────────────────────────────
    if (data.industry && data.industry.length > 100) {
      throw new BadRequestException('Industry must not exceed 100 characters');
    }

    // ─── Optional: employeeRange ─────────────────────────────────────────
    if (data.employeeRange && !ALLOWED_EMPLOYEE_RANGES.includes(data.employeeRange)) {
      throw new BadRequestException(
        `Employee range must be one of: ${ALLOWED_EMPLOYEE_RANGES.join(', ')}`,
      );
    }

    // ─── Optional: countryCode (ISO 3166-1 alpha-2) ──────────────────────
    if (data.countryCode && !COUNTRY_CODE_REGEX.test(data.countryCode)) {
      throw new BadRequestException('Country code must be a 2-letter code (e.g. PK, US)');
    }

    // ─── Optional: website ───────────────────────────────────────────────
    if (data.website && !URL_REGEX.test(data.website.trim())) {
      throw new BadRequestException('Website must be a valid URL (e.g. https://example.com)');
    }

    // ─── Optional: description ───────────────────────────────────────────
    if (data.description && data.description.length > 2000) {
      throw new BadRequestException('Description must not exceed 2000 characters');
    }

    // ─── Optional: logoUrl ───────────────────────────────────────────────
    if (data.logoUrl && !URL_REGEX.test(data.logoUrl.trim())) {
      throw new BadRequestException('Logo URL must be a valid URL');
    }
  }

  async createOrganisation(userId: string, data: CreateOrgDto) {
    // ─── Validate input ──────────────────────────────────────────────────
    this.validateCreateOrgInput(data);

    const legalName = data.legalName.trim();
    const tradingName = data.tradingName?.trim() || null;

    // ─── Duplicate check: same legalName (case-insensitive, not deleted) ─
    const existing = await this.prisma.organisation.findFirst({
      where: {
        legalName: { equals: legalName, mode: 'insensitive' },
        deletedAt: null,
      },
    });
    if (existing) {
      throw new ConflictException(
        `An organisation with the name "${legalName}" already exists`,
      );
    }

    // Create organisation with pending status
    const org = await this.prisma.organisation.create({
      data: {
        legalName,
        tradingName,
        organisationType: data.organisationType,
        industry: data.industry?.trim() || null,
        countryCode: data.countryCode?.toUpperCase() || null,
        timezone: data.timezone?.trim() || 'UTC',
        website: data.website?.trim() || null,
        description: data.description?.trim() || null,
        employeeRange: data.employeeRange || null,
        logoUrl: data.logoUrl?.trim() || null,
        status: 'pending',
        creatorId: userId,
        members: {
          create: {
            userId: userId,
            role: 'admin',
            status: 'active',
          },
        },
      },
      include: {
        members: {
          where: { userId },
        },
      },
    });

    // Assign org_admin role to creator
    let orgAdminRole = await this.prisma.role.findUnique({
      where: { name: 'org_admin' },
    });

    if (!orgAdminRole) {
      orgAdminRole = await this.prisma.role.create({
        data: { name: 'org_admin' },
      });
    }

    await this.prisma.userRole.create({
      data: {
        userId,
        roleId: orgAdminRole.id,
      },
    }).catch(() => {
      // Role already assigned, ignore
    });

    // Transform to match response format
    return {
      id: org.id,
      legalName: org.legalName,
      tradingName: org.tradingName,
      organisationType: org.organisationType,
      industry: org.industry,
      countryCode: org.countryCode,
      timezone: org.timezone,
      website: org.website,
      description: org.description,
      employeeRange: org.employeeRange,
      logoUrl: org.logoUrl,
      status: org.status,
      createdAt: org.createdAt,
    };
  }

  async getMyOrganisations(userId: string) {
    const orgs = await this.prisma.organisation.findMany({
      where: {
        members: {
          some: {
            userId: userId,
          },
        },
        deletedAt: null,
        status: { not: 'deleted' },
      },
      include: {
        members: {
          where: { userId },
          select: { role: true, status: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return orgs.map((org) => ({
      id: org.id,
      legalName: org.legalName,
      tradingName: org.tradingName,
      organisationType: org.organisationType,
      industry: org.industry,
      logoUrl: org.logoUrl,
      status: org.status,
      myRole: org.members[0]?.role || 'member',
      myStatus: org.members[0]?.status || 'active',
      createdAt: org.createdAt,
    }));
  }

  async getOrganisationDetails(orgId: string, userId: string) {
    // Check if user is member
    const member = await this.prisma.organisationMember.findUnique({
      where: {
        organisationId_userId: {
          organisationId: orgId,
          userId: userId,
        },
      },
    });

    if (!member) {
      throw new BadRequestException('You are not a member of this organisation');
    }

    const org = await this.prisma.organisation.findUnique({
      where: { id: orgId },
      include: {
        members: {
          include: {
            user: {
              select: {
                id: true,
                email: true,
                name: true,
              },
            },
          },
        },
        invites: true,
      },
    });

    if (!org) {
      throw new NotFoundException('Organisation not found');
    }

    return {
      id: org.id,
      legalName: org.legalName,
      tradingName: org.tradingName,
      organisationType: org.organisationType,
      industry: org.industry,
      countryCode: org.countryCode,
      timezone: org.timezone,
      website: org.website,
      description: org.description,
      employeeRange: org.employeeRange,
      logoUrl: org.logoUrl,
      status: org.status,
      createdAt: org.createdAt,
    };
  }

  async updateOrganisation(orgId: string, userId: string, data: Partial<CreateOrgDto>) {
    // Check if user is org admin
    const member = await this.prisma.organisationMember.findUnique({
      where: {
        organisationId_userId: {
          organisationId: orgId,
          userId: userId,
        },
      },
    });

    if (!member || member.role !== 'admin') {
      throw new ForbiddenException('Only organisation admins can update the organisation');
    }

    // ─── Validate provided fields (only run checks on what's sent) ───────
    if (data.legalName !== undefined) {
      if (!data.legalName || !data.legalName.trim()) {
        throw new BadRequestException('Legal name cannot be empty');
      }
      const trimmed = data.legalName.trim();
      if (trimmed.length < 2) throw new BadRequestException('Legal name must be at least 2 characters');
      if (trimmed.length > 100) throw new BadRequestException('Legal name must not exceed 100 characters');

      // Duplicate check excluding self
      const existing = await this.prisma.organisation.findFirst({
        where: {
          legalName: { equals: trimmed, mode: 'insensitive' },
          deletedAt: null,
          NOT: { id: orgId },
        },
      });
      if (existing) {
        throw new ConflictException(`An organisation with the name "${trimmed}" already exists`);
      }
      data.legalName = trimmed;
    }

    if (data.organisationType !== undefined && !ALLOWED_ORG_TYPES.includes(data.organisationType)) {
      throw new BadRequestException(`Organisation type must be one of: ${ALLOWED_ORG_TYPES.join(', ')}`);
    }
    if (data.employeeRange !== undefined && data.employeeRange !== null && data.employeeRange !== '' && !ALLOWED_EMPLOYEE_RANGES.includes(data.employeeRange)) {
      throw new BadRequestException(`Employee range must be one of: ${ALLOWED_EMPLOYEE_RANGES.join(', ')}`);
    }
    if (data.countryCode !== undefined && data.countryCode !== null && data.countryCode !== '' && !COUNTRY_CODE_REGEX.test(data.countryCode)) {
      throw new BadRequestException('Country code must be a 2-letter code (e.g. PK, US)');
    }
    if (data.website !== undefined && data.website !== null && data.website !== '' && !URL_REGEX.test(data.website.trim())) {
      throw new BadRequestException('Website must be a valid URL (e.g. https://example.com)');
    }
    if (data.logoUrl !== undefined && data.logoUrl !== null && data.logoUrl !== '' && !URL_REGEX.test(data.logoUrl.trim())) {
      throw new BadRequestException('Logo URL must be a valid URL');
    }
    if (data.description !== undefined && data.description !== null && data.description.length > 2000) {
      throw new BadRequestException('Description must not exceed 2000 characters');
    }
    if (data.tradingName !== undefined && data.tradingName !== null && data.tradingName.length > 100) {
      throw new BadRequestException('Trading name must not exceed 100 characters');
    }
    if (data.countryCode) {
      data.countryCode = data.countryCode.toUpperCase();
    }

    const org = await this.prisma.organisation.update({
      where: { id: orgId },
      data,
    });

    return {
      success: true,
      message: 'Organisation updated successfully',
      data: org,
    };
  }

  async deleteOrganisation(orgId: string, userId: string) {
    // Check if user is org admin
    const member = await this.prisma.organisationMember.findUnique({
      where: {
        organisationId_userId: {
          organisationId: orgId,
          userId: userId,
        },
      },
    });

    if (!member || member.role !== 'admin') {
      throw new BadRequestException('Only organisation admins can delete the organisation');
    }

    // Soft delete with status
    const org = await this.prisma.organisation.update({
      where: { id: orgId },
      data: {
        deletedAt: new Date(),
        status: 'deleted',
      },
    });

    return {
      success: true,
      message: 'Organisation deleted successfully',
      data: org,
    };
  }

  // ============ MEMBERS & INVITES ============

  async getMembers(requestingUserId: string, orgId: string) {
    // Verify requesting user is a member of this org
    const membership = await this.prisma.organisationMember.findFirst({
      where: { userId: requestingUserId, organisationId: orgId },
    });
    if (!membership) {
      throw new ForbiddenException('Access denied: You are not a member of this organisation');
    }

    const members = await this.prisma.organisationMember.findMany({
      where: { organisationId: orgId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            roles: {
              include: { role: true }
            }
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return members.map((m) => {
      // Get interviewer approval status if user has interviewer role
      let approvalStatus = null;
      if (m.role === 'interviewer') {
        const interviewerRole = m.user.roles.find(ur => ur.role.name === 'interviewer');
        if (interviewerRole) {
          approvalStatus = interviewerRole.status;
        }
      }

      return {
        userId: m.userId,
        firstName: m.user.name.split(' ')[0],
        lastName: m.user.name.split(' ').slice(1).join(' ') || '',
        email: m.user.email,
        avatarUrl: null, // TODO: Add profile image
        role: m.role,
        status: m.status,
        joinedAt: m.createdAt,
        createdAt: m.createdAt,
        approvalStatus: approvalStatus, // ✅ Now fetches from UserRole.status
      };
    });
  }

  async updateMember(orgId: string, requestingUserId: string, userId: string, data: { role?: string; status?: string }) {
    // Check if requesting user is org admin
    const requestingMember = await this.prisma.organisationMember.findUnique({
      where: {
        organisationId_userId: {
          organisationId: orgId,
          userId: requestingUserId,
        },
      },
    });

    if (!requestingMember || requestingMember.role !== 'admin') {
      throw new BadRequestException('Only organisation admins can change member roles');
    }

    // Find the member to update
    const member = await this.prisma.organisationMember.findUnique({
      where: {
        organisationId_userId: {
          organisationId: orgId,
          userId: userId,
        },
      },
    });

    if (!member) {
      throw new NotFoundException('Member not found');
    }

    // Update organisation member
    await this.prisma.organisationMember.update({
      where: {
        organisationId_userId: {
          organisationId: orgId,
          userId: userId,
        },
      },
      data,
    });

    // If role is being changed to "interviewer", create approval request
    if (data.role === 'interviewer') {
      let interviewerRole = await this.prisma.role.findUnique({
        where: { name: 'interviewer' },
      });

      if (!interviewerRole) {
        interviewerRole = await this.prisma.role.create({
          data: { name: 'interviewer' },
        });
      }

      // Check if user already has interviewer role
      const existingRole = await this.prisma.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: userId,
            roleId: interviewerRole.id,
          },
        },
      });

      if (!existingRole) {
        // Create new pending interviewer role
        await this.prisma.userRole.create({
          data: {
            userId: userId,
            roleId: interviewerRole.id,
            status: 'pending',
          },
        });

        // Notify platform admin
        try {
          const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { email: true, name: true },
          });

          const org = await this.prisma.organisation.findUnique({
            where: { id: orgId },
            select: { legalName: true },
          });

          const adminEmail = process.env.PLATFORM_ADMIN_EMAIL || 'admin@nexyre.com';
          await this.mail.sendMail({
            to: adminEmail,
            subject: `New Interviewer Application: ${user.name}`,
            html: `
              <h2>New Interviewer Application</h2>
              <p><strong>${user.name}</strong> (${user.email}) has been assigned the interviewer role and requires your approval.</p>
              <p>Organization: <strong>${org.legalName}</strong></p>
              <p><a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/admin/interviewers">Review applications</a></p>
            `,
          });
        } catch (error) {
          console.error('Failed to send interviewer notification email:', error);
        }
      } else if (existingRole.status !== 'pending') {
        // If role exists but not pending (approved, rejected, or any other status)
        // Update to pending for new approval (e.g., role was approved, changed to client, then back to interviewer)
        await this.prisma.userRole.update({
          where: { id: existingRole.id },
          data: { status: 'pending' },
        });

        // Notify platform admin
        try {
          const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { email: true, name: true },
          });

          const org = await this.prisma.organisation.findUnique({
            where: { id: orgId },
            select: { legalName: true },
          });

          const adminEmail = process.env.PLATFORM_ADMIN_EMAIL || 'admin@nexyre.com';
          const subject = existingRole.status === 'rejected'
            ? `Interviewer Re-Application: ${user.name}`
            : `Interviewer Role Reassignment: ${user.name}`;

          await this.mail.sendMail({
            to: adminEmail,
            subject: subject,
            html: `
              <h2>${subject}</h2>
              <p><strong>${user.name}</strong> (${user.email}) has been reassigned the interviewer role and requires your approval.</p>
              <p>Organization: <strong>${org.legalName}</strong></p>
              <p><a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/admin/interviewers">Review applications</a></p>
            `,
          });
        } catch (error) {
          console.error('Failed to send interviewer notification email:', error);
        }
      }
      // If status is already 'pending', don't change or email again
    }
  }

  async removeMember(requestingUserId: string, orgId: string, userId: string) {
    // Verify requesting user is an admin of this org
    const requestingMembership = await this.prisma.organisationMember.findFirst({
      where: { userId: requestingUserId, organisationId: orgId, role: 'admin' },
    });
    if (!requestingMembership) {
      throw new ForbiddenException('Access denied: Only org admins can remove members');
    }

    await this.prisma.organisationMember.delete({
      where: {
        organisationId_userId: {
          organisationId: orgId,
          userId: userId,
        },
      },
    });
  }

  async invite(orgId: string, userId: string, body: { email: string; role: string }) {
    // ─── Validate input ──────────────────────────────────────────────────
    if (!body || typeof body !== 'object') {
      throw new BadRequestException('Invalid request body');
    }
    if (!body.email || typeof body.email !== 'string' || !body.email.trim()) {
      throw new BadRequestException('Email is required');
    }
    const email = body.email.trim().toLowerCase();
    if (email.length > 254) {
      throw new BadRequestException('Email must not exceed 254 characters');
    }
    if (!EMAIL_REGEX.test(email)) {
      throw new BadRequestException('Email must be a valid email address');
    }
    if (!body.role || typeof body.role !== 'string') {
      throw new BadRequestException('Role is required');
    }
    if (!ALLOWED_INVITE_ROLES.includes(body.role)) {
      throw new BadRequestException(
        `Role must be one of: ${ALLOWED_INVITE_ROLES.join(', ')}`,
      );
    }

    // Check org exists and is active
    const org = await this.prisma.organisation.findUnique({
      where: { id: orgId },
    });

    if (!org) {
      throw new NotFoundException('Organisation not found');
    }

    if (org.status !== 'active') {
      throw new BadRequestException('Members can only be invited after the organisation is approved and active');
    }

    // Check if user is org admin
    const member = await this.prisma.organisationMember.findUnique({
      where: {
        organisationId_userId: {
          organisationId: orgId,
          userId: userId,
        },
      },
      include: { user: { select: { email: true } } },
    });

    if (!member || member.role !== 'admin') {
      throw new ForbiddenException('Only organisation admins can invite members');
    }

    // Block self-invite
    if (member.user?.email?.toLowerCase() === email) {
      throw new BadRequestException('You cannot invite yourself');
    }

    // Check if the invitee is already a member of this org
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingUser) {
      const existingMember = await this.prisma.organisationMember.findUnique({
        where: {
          organisationId_userId: {
            organisationId: orgId,
            userId: existingUser.id,
          },
        },
      });
      if (existingMember) {
        throw new ConflictException('This user is already a member of the organisation');
      }
    }

    // Check for pending invite
    const pendingInvite = await this.prisma.organisationInvite.findFirst({
      where: {
        organisationId: orgId,
        email: email,
        status: 'pending',
        expiresAt: { gt: new Date() },
      },
    });

    if (pendingInvite) {
      throw new ConflictException('An active invite already exists for this email');
    }

    // Generate token
    const crypto = require('crypto');
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    // Create invite
    const invite = await this.prisma.organisationInvite.create({
      data: {
        organisationId: orgId,
        email: email,
        role: body.role,
        token: token,
        expiresAt: expiresAt,
      },
    });

    // Send email
    const inviteUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/organisations/invite/${token}`;

    try {
      await this.mail.sendMail({
        to: email,
        subject: `You're invited to ${org.legalName}`,
        html: `
          <h2>You're invited to join ${org.legalName}</h2>
          <p>You've been invited to join <strong>${org.legalName}</strong> as an <strong>${body.role}</strong>.</p>
          <p><a href="${inviteUrl}">Accept invitation</a></p>
          <p>This invitation expires in 7 days.</p>
        `,
      });
    } catch (error) {
      // Log error but don't fail - invite was created
      console.error('Failed to send invite email:', error);
    }

    return {
      success: true,
      message: 'Invitation sent successfully',
      data: invite,
    };
  }

  async getInvites(requestingUserId: string, orgId: string) {
    // Verify requesting user is an admin of this org
    const membership = await this.prisma.organisationMember.findFirst({
      where: { userId: requestingUserId, organisationId: orgId, role: 'admin' },
    });
    if (!membership) {
      throw new ForbiddenException('Access denied: Only org admins can view invites');
    }

    const invites = await this.prisma.organisationInvite.findMany({
      where: {
        organisationId: orgId,
        status: 'pending', // Only show pending invites
      },
      orderBy: { createdAt: 'desc' },
    });

    return invites.map((inv) => ({
      id: inv.id,
      email: inv.email,
      role: inv.role,
      status: inv.status,
      expiresAt: inv.expiresAt,
      acceptedAt: inv.acceptedAt,
      createdAt: inv.createdAt,
      invitedBy: 'Admin', // TODO: Store inviter info
    }));
  }

  async deleteInvite(requestingUserId: string, orgId: string, inviteId: string) {
    // Verify requesting user is an admin of this org
    const membership = await this.prisma.organisationMember.findFirst({
      where: { userId: requestingUserId, organisationId: orgId, role: 'admin' },
    });
    if (!membership) {
      throw new ForbiddenException('Access denied: Only org admins can delete invites');
    }

    const invite = await this.prisma.organisationInvite.findUnique({
      where: { id: inviteId },
    });

    if (!invite || invite.organisationId !== orgId) {
      throw new NotFoundException('Invite not found');
    }

    await this.prisma.organisationInvite.delete({
      where: { id: inviteId },
    });

    return {
      success: true,
      message: 'Invitation cancelled',
    };
  }

  async getInvitePreview(token: string) {
    const invite = await this.prisma.organisationInvite.findUnique({
      where: { token },
      include: {
        organisation: {
          select: { id: true, legalName: true },
        },
      },
    });

    if (!invite) {
      throw new NotFoundException('Invitation not found');
    }

    if (invite.expiresAt < new Date()) {
      throw new BadRequestException('Invitation has expired');
    }

    if (invite.acceptedAt) {
      throw new BadRequestException('Invitation has already been accepted');
    }

    return {
      email: invite.email,
      orgName: invite.organisation.legalName,
      role: invite.role,
      expiresAt: invite.expiresAt,
    };
  }

  async acceptInvite(token: string) {
    const invite = await this.prisma.organisationInvite.findUnique({
      where: { token },
      include: {
        organisation: true,
      },
    });

    if (!invite) {
      throw new NotFoundException('Invitation not found');
    }

    if (invite.expiresAt < new Date()) {
      throw new BadRequestException('Invitation has expired');
    }

    if (invite.acceptedAt) {
      throw new BadRequestException('Invitation has already been accepted');
    }

    // Find user by email
    const user = await this.prisma.user.findUnique({
      where: { email: invite.email },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    // Check if already a member
    const existingMember = await this.prisma.organisationMember.findUnique({
      where: {
        organisationId_userId: {
          organisationId: invite.organisationId,
          userId: user.id,
        },
      },
    });

    if (existingMember) {
      throw new BadRequestException('User is already a member of this organisation');
    }

    // Add as member
    await this.prisma.organisationMember.create({
      data: {
        organisationId: invite.organisationId,
        userId: user.id,
        role: invite.role,
        status: 'active',
      },
    });

    // Mark invite as accepted
    await this.prisma.organisationInvite.update({
      where: { id: invite.id },
      data: { acceptedAt: new Date(), status: 'accepted' },
    });

    // If role is interviewer, assign role with pending approval status
    if (invite.role === 'interviewer') {
      let interviewerRole = await this.prisma.role.findUnique({
        where: { name: 'interviewer' },
      });

      if (!interviewerRole) {
        interviewerRole = await this.prisma.role.create({
          data: { name: 'interviewer' },
        });
      }

      // Check if user already has interviewer role
      const existingRole = await this.prisma.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: user.id,
            roleId: interviewerRole.id,
          },
        },
      });

      if (!existingRole) {
        // Create new pending interviewer role
        await this.prisma.userRole.create({
          data: {
            userId: user.id,
            roleId: interviewerRole.id,
            status: 'pending', // Interviewer role needs platform admin approval
          },
        });

        // Notify platform admin about new interviewer application
        try {
          const adminEmail = process.env.PLATFORM_ADMIN_EMAIL || 'admin@nexyre.com';
          await this.mail.sendMail({
            to: adminEmail,
            subject: `New Interviewer Application: ${user.name}`,
            html: `
              <h2>New Interviewer Application</h2>
              <p><strong>${user.name}</strong> (${user.email}) has accepted an interviewer invitation and requires your approval.</p>
              <p>Organization: <strong>${invite.organisation.legalName}</strong></p>
              <p><a href="${process.env.FRONTEND_URL || 'http://localhost:3000'}/admin/interviewers">Review applications</a></p>
            `,
          });
        } catch (error) {
          console.error('Failed to send interviewer notification email:', error);
          // Don't fail the entire operation if email fails
        }
      } else if (existingRole.status === 'rejected') {
        // If previously rejected, allow re-application
        await this.prisma.userRole.update({
          where: { id: existingRole.id },
          data: { status: 'pending' },
        });
      }
      // If already pending or approved, do nothing (maintain current status)
    }

    return {
      id: invite.organisation.id,
      legalName: invite.organisation.legalName,
      tradingName: invite.organisation.tradingName,
      organisationType: invite.organisation.organisationType,
      industry: invite.organisation.industry,
      countryCode: invite.organisation.countryCode,
      timezone: invite.organisation.timezone,
      website: invite.organisation.website,
      description: invite.organisation.description,
      employeeRange: invite.organisation.employeeRange,
      logoUrl: invite.organisation.logoUrl,
      status: invite.organisation.status,
      createdAt: invite.organisation.createdAt,
      // Clear indication of what happened
      roleAssigned: invite.role,
      interviewerApprovalRequired: invite.role === 'interviewer', // Platform admin approval needed for interviewers
    };
  }

  // ============ ADMIN ENDPOINTS ============

  async listAllOrganisations() {
    const orgs = await this.prisma.organisation.findMany({
      where: {
        deletedAt: null,
      },
      include: {
        members: true,
        creator: {
          select: { id: true, email: true, name: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return orgs.map((org) => ({
      id: org.id,
      legalName: org.legalName,
      tradingName: org.tradingName,
      organisationType: org.organisationType,
      status: org.status,
      memberCount: org.members.length,
      createdAt: org.createdAt,
      orgAdminEmail: org.creator.email,
    }));
  }

  async listPendingOrganisations() {
    const orgs = await this.prisma.organisation.findMany({
      where: {
        status: 'pending',
        deletedAt: null,
      },
      include: {
        creator: {
          select: {
            id: true,
            email: true,
            name: true,
          },
        },
        members: {
          select: { userId: true, role: true },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return orgs.map((org) => ({
      id: org.id,
      legalName: org.legalName,
      tradingName: org.tradingName,
      organisationType: org.organisationType,
      status: org.status,
      memberCount: org.members.length,
      createdAt: org.createdAt,
      creatorEmail: org.creator.email,
    }));
  }

  async approveOrganisation(orgId: string) {
    const org = await this.prisma.organisation.findUnique({
      where: { id: orgId },
    });

    if (!org) {
      throw new NotFoundException('Organisation not found');
    }

    if (org.status !== 'pending') {
      throw new BadRequestException('Only pending organisations can be approved');
    }

    const updated = await this.prisma.organisation.update({
      where: { id: orgId },
      data: { status: 'active' },
    });

    return {
      success: true,
      message: 'Organisation approved successfully',
      data: updated,
    };
  }

  async rejectOrganisation(orgId: string) {
    const org = await this.prisma.organisation.findUnique({
      where: { id: orgId },
    });

    if (!org) {
      throw new NotFoundException('Organisation not found');
    }

    if (org.status !== 'pending') {
      throw new BadRequestException('Only pending organisations can be rejected');
    }

    const updated = await this.prisma.organisation.update({
      where: { id: orgId },
      data: { status: 'rejected' },
    });

    return {
      success: true,
      message: 'Organisation rejected successfully',
      data: updated,
    };
  }

  async suspendOrganisation(orgId: string) {
    const org = await this.prisma.organisation.findUnique({
      where: { id: orgId },
    });

    if (!org) {
      throw new NotFoundException('Organisation not found');
    }

    const updated = await this.prisma.organisation.update({
      where: { id: orgId },
      data: { status: 'suspended' },
    });

    return {
      success: true,
      message: 'Organisation suspended successfully',
      data: updated,
    };
  }

  async adminDeleteOrganisation(orgId: string) {
    const org = await this.prisma.organisation.findUnique({
      where: { id: orgId },
    });

    if (!org) {
      throw new NotFoundException('Organisation not found');
    }

    await this.prisma.organisation.update({
      where: { id: orgId },
      data: { deletedAt: new Date(), status: 'deleted' },
    });

    return {
      success: true,
      message: 'Organisation deleted successfully',
    };
  }
}

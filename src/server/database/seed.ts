import { config } from '../config/env.ts';
import { getPublicReferenceSeed, getDevDemoSeed } from './seedData.ts';
import { runMigrations } from './migrate.ts';
import { getPgPool, getServiceAdminClient, isPostgresPoolConfigured, isSupabaseAdminConfigured } from './supabase.ts';

async function seedDatabase() {
  if (isPostgresPoolConfigured()) {
    await runMigrations();
  }

  const pub = getPublicReferenceSeed();

  if (isSupabaseAdminConfigured()) {
    const sb = getServiceAdminClient();

    for (const s of pub.governmentSchemes) {
      await sb.from('government_schemes').upsert({
        id: s.id,
        name: s.name,
        hindi_name: s.hindiName || null,
        kannada_name: s.kannadaName || null,
        category: s.category,
        target_beneficiaries: s.targetBeneficiaries,
        description: s.description,
        eligibility: s.eligibility,
        benefits: s.benefits,
        required_documents: s.requiredDocuments,
        official_url: s.officialUrl,
        source_name: s.sourceName,
        last_verified: s.lastVerified,
        state_coverage: s.stateCoverage,
      });
    }

    for (const item of pub.governmentInfoItems) {
      await sb.from('government_info_items').upsert({
        id: item.id,
        category: item.category,
        title: item.title,
        title_hindi: item.titleHindi || null,
        title_kannada: item.titleKannada || null,
        department: item.department,
        description: item.description,
        description_hindi: item.descriptionHindi || null,
        description_kannada: item.descriptionKannada || null,
        target_occupations: item.targetOccupations,
        state: item.state,
        languages: item.languages,
        eligibility_criteria: item.eligibilityCriteria,
        benefits: item.benefits,
        required_documents: item.requiredDocuments,
        official_source_url: item.officialSourceUrl,
        source_domain: item.sourceDomain,
        is_verified_govt_source: item.isVerifiedGovtSource,
        published_date: item.publishedDate,
        last_verified_at: item.lastVerifiedAt,
        is_stale: item.isStale,
        staleness_days: item.stalenessDays,
        duplicate_checksum: item.duplicateChecksum,
        application_steps: item.applicationSteps || null,
        helpline_number: item.helplineNumber || null,
        video_metadata: item.videoMetadata || null,
        verified_by_admin_id: item.verifiedByAdminId || null,
        admin_correction_notes: item.adminCorrectionNotes || null,
        status: item.status,
      });
    }

    for (const n of pub.newsArticles) {
      await sb.from('news_articles').upsert({
        id: n.id,
        headline: n.headline,
        summary: n.summary,
        category: n.category,
        source: n.source,
        source_url: n.sourceUrl,
        published_at: n.publishedAt,
        state: n.state,
        is_official_pib: n.isOfficialPib,
        duplicate_checksum: n.duplicateChecksum || null,
        verification_status: n.verificationStatus || 'pending_admin_review',
      });
    }

    for (const l of pub.learningResources) {
      await sb.from('learning_resources').upsert({
        id: l.id,
        title: l.title,
        hindi_title: l.hindiTitle || null,
        kannada_title: l.kannadaTitle || null,
        category: l.category,
        channel_name: l.channelName,
        duration_minutes: l.durationMinutes,
        video_url: l.videoUrl,
        thumbnail_url: l.thumbnailUrl,
        description: l.description,
        level: l.level,
      });
    }

    // Seed dev-only personas ONLY if explicitly requested in non-production
    if (!config.isProduction && config.enableDemoMode) {
      const dev = getDevDemoSeed();
      for (const u of dev.users) {
        await sb.from('users').upsert({
          id: u.id,
          name: u.name,
          phone_masked: u.phone,
          phone_hash: u.phoneHash,
          role: u.role,
          email: u.email || null,
          preferred_language: u.preferredLanguage,
          city: u.city,
          state: u.state,
          verified_mobile: u.verifiedBadges.mobile,
          verified_identity: u.verifiedBadges.identity,
          verified_business: u.verifiedBadges.business,
          verified_skills: u.verifiedBadges.skills,
          kyc_status: u.kycStatus,
          status: u.status,
          suspension_reason: u.suspensionReason || null,
          kyc_details: u.kycDetails || null,
          created_at: u.createdAt,
        });
      }
      for (const wp of dev.workerProfiles) {
        await sb.from('worker_profiles').upsert({
          user_id: wp.userId,
          occupation: wp.occupation,
          skills: wp.skills,
          experience_years: wp.experienceYears,
          expected_daily_wage: wp.expectedDailyWage,
          expected_monthly_wage: wp.expectedMonthlyWage || null,
          availability: wp.availability,
          rating: wp.rating,
          completed_jobs_count: wp.completedJobsCount,
          latitude: wp.currentLocation.lat,
          longitude: wp.currentLocation.lng,
          city: wp.currentLocation.city,
          area: wp.currentLocation.area,
          state: wp.currentLocation.state,
          pincode: wp.currentLocation.pincode,
          bio: wp.bio || null,
          emergency_contacts: wp.emergencyContacts || [],
        });
      }
      for (const ep of dev.employerProfiles) {
        await sb.from('employer_profiles').upsert({
          user_id: ep.userId,
          company_name: ep.companyName,
          business_type: ep.businessType,
          gstin: ep.gstin || null,
          business_address: ep.businessAddress,
          verified_at: ep.verifiedAt || null,
          rating: ep.rating,
          total_hires: ep.totalHires,
        });
      }
      for (const j of dev.jobPostings) {
        await sb.from('jobs').upsert({
          id: j.id,
          employer_id: j.employerId,
          employer_name: j.employerName,
          employer_verified: j.employerVerified,
          title: j.title,
          occupation: j.occupation,
          required_skills: j.requiredSkills,
          wage_amount: j.wageAmount,
          wage_type: j.wageType,
          latitude: j.location.lat,
          longitude: j.location.lng,
          city: j.location.city,
          area: j.location.area,
          state: j.location.state,
          pincode: j.location.pincode,
          landmark: j.location.landmark || null,
          vacancies: j.vacancies,
          filled_count: j.filledCount,
          working_hours: j.workingHours,
          duration: j.duration,
          perk_accommodation: j.perks.accommodation,
          perk_food: j.perks.food,
          perk_transport: j.perks.transport,
          perk_safety_gear: j.perks.safetyGear,
          description: j.description,
          status: j.status,
          is_sample_listing: Boolean(j.isSampleListing),
          required_experience_years: j.requiredExperienceYears || 0,
          posted_at: j.postedAt,
        });
      }
      for (const w of dev.workDiaryEntries) {
        await sb.from('work_diaries').upsert({
          id: w.id,
          worker_id: w.workerId,
          employer_id: w.employerId || null,
          employer_name: w.employerName,
          job_title: w.jobTitle || null,
          work_date: w.workDate,
          hours_worked: w.hoursWorked,
          agreed_daily_wage: w.agreedDailyWage,
          overtime_hours: w.overtimeHours,
          overtime_wage: w.overtimeWage,
          total_earned: w.totalEarned,
          payment_received: w.paymentReceived,
          balance_pending: w.balancePending,
          status: w.status,
          notes: w.notes || null,
          dispute_reason: w.disputeReason || null,
        });
      }
      console.log('Seeded public reference data AND dev demo fixtures (ENABLE_DEMO_MODE=true).');
    } else {
      console.log('Seeded public reference schemes, government circulars, news, and learning resources.');
    }
    return;
  }

  if (getPgPool()) {
    console.log('PostgreSQL migrations complete. Configure SUPABASE_SERVICE_ROLE_KEY to seed Supabase tables via REST.');
    return;
  }

  console.log('Neither DATABASE_URL nor SUPABASE_SERVICE_ROLE_KEY is configured. Configure .env before running db:seed.');
}

seedDatabase()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });

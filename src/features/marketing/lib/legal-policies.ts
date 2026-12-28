export const legalPolicies = [
  {
    slug: "privacy",
    title: "Privacy policy",
    sections: [
      {
        title: "Account and business contact information",
        text: "The proposed notice covers account registration, authentication, business enquiries and billing-related contact information. Each purpose and recipient must be confirmed before publication.",
      },
      {
        title: "Clinic and patient information",
        text: "The clinic workspace processes clinical and administrative records for authorized clinic workflows. The respective responsibilities of clinics and the service operator must be defined in approved agreements.",
      },
      {
        title: "Service providers and requests",
        text: "The final notice must identify relevant service providers, data locations, retention periods, contact channels and procedures for individual privacy requests.",
      },
    ],
  },
  {
    slug: "terms",
    title: "Terms of service",
    sections: [
      {
        title: "Account and workspace responsibilities",
        text: "Proposed terms address authorized clinic use, accurate account information, credential protection, role management and appropriate use of the software.",
      },
      {
        title: "Clinical responsibility",
        text: "The workspace supports clinic administration and record keeping. Proposed terms distinguish software functionality from professional clinical decisions.",
      },
      {
        title: "Commercial agreement",
        text: "The final agreement must identify the contracting party, fees, service commitments, liability provisions, termination and dispute arrangements.",
      },
    ],
  },
  {
    slug: "subscription",
    title: "Subscription and cancellation policy",
    sections: [
      {
        title: "Trial authorization",
        text: "Eligible invited clinics receive one seven-day trial (168 hours from clinic activation) with no upfront payment. At expiry, new billable operations are restricted. An active, authorized owner can export structured patient records. The card-free trial does not renew automatically. A separate AutoPay offer requires verified recurring payment authorization. Review the amount, charge date and recurring interval before authorizing. The provider may require a verification payment.",
      },
      {
        title: "Renewal and cancellation",
        text: "Request cancellation before the first scheduled charge if you do not wish to continue. Confirm the cancellation status in Billing. A request alone is not proof of cancellation.",
      },
      {
        title: "Plan changes and expiry",
        text: "Eligible subscriptions may request plan changes. Access and capacity depend on the applicable plan. Final notice periods, fees and termination terms require approval.",
      },
    ],
  },
  {
    slug: "refunds",
    title: "Refund policy",
    sections: [
      {
        title: "Billing enquiries",
        text: "Proposed procedures cover disputed, duplicate or incorrect charges and requests for billing assistance. Do not share card details or patient information in a sales enquiry.",
      },
      {
        title: "Refund assessment",
        text: "Eligibility, applicable exceptions, request channels, timelines and payment-provider handling must be approved before publication. No blanket no-refund rule or refund guarantee is established by this draft.",
      },
    ],
  },
  {
    slug: "data-retention",
    title: "Data retention and deletion policy",
    sections: [
      {
        title: "Subscription expiry and records",
        text: "Subscription expiry restricts paid access and does not itself delete clinic records. This does not establish a guarantee of indefinite retention.",
      },
      {
        title: "Retention and deletion",
        text: "The final policy must establish category-specific retention periods, lawful preservation requirements, backup treatment, deletion procedures and authorized export arrangements.",
      },
      {
        title: "Request verification",
        text: "Proposed procedures require appropriate identity and authority checks before releasing or deleting clinic information. Operational acceptance and approved response timelines are required.",
      },
    ],
  },
] as const;

export function findLegalPolicy(slug: string) {
  return legalPolicies.find((policy) => policy.slug === slug);
}

// Publication requires an approved, versioned revision of all five policies.
// Do not introduce an environment-only bypass for the pending catalogue.
export function commercialPoliciesPublished(): boolean {
  return false;
}

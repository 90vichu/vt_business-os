// One description of every record type. Forms, lists, filters, validation, import, the AI tools and the MCP server all read from here.

export type EntityKey = 'companies' | 'contacts' | 'vendors' | 'investors' | 'opportunities' | 'interactions' | 'tasks' | 'documents' | 'quotations';
export type FieldType = 'text' | 'textarea' | 'email' | 'phone' | 'url' | 'date' | 'time' | 'datetime' | 'number' | 'select' | 'tags' | 'ref' | 'member';

export type Field = {
  name: string; label: string; type: FieldType; options?: readonly string[]; ref?: EntityKey; required?: boolean; default?: string;
  help?: string; wide?: boolean; group?: 'main' | 'more'; virtual?: boolean; readOnly?: boolean; importAs?: readonly string[];
};
export type Column = { name: string; label: string; kind?: 'status' | 'date' | 'datetime' | 'link' | 'money' | 'phone' | 'email' | 'tags' | 'size' };
export type Entity = {
  key: EntityKey; singular: string; plural: string; nav: string; title: string; view: string;
  fields: Field[]; columns: Column[]; filters: string[]; sorts: { name: string; label: string; desc?: boolean }[]; status?: string; importable?: boolean;
};

const PRIORITY = ['Low', 'Medium', 'High', 'Urgent'] as const;
const CURRENCY = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD'] as const;
export const STAGES = ['New lead', 'Researching', 'Contact identified', 'Initial outreach sent', 'Response received', 'Meeting scheduled', 'Demo completed', 'Pilot discussion', 'LOI received', 'Negotiation', 'Client onboarded', 'Lost opportunity'] as const;
export const COMPLIANCE_CATEGORIES = ['Chief Compliance Officer', 'Compliance Officer', 'Money Laundering Reporting Officer'] as const;

const f = (name: string, label: string, type: FieldType = 'text', extra: Partial<Field> = {}): Field => ({ name, label, type, group: 'main', ...extra });
const more = { group: 'more' } as const;
const priority = f('priority', 'Priority', 'select', { options: PRIORITY, default: 'Medium' });
const notes = f('notes', 'Notes', 'textarea', { wide: true, importAs: ['remarks', 'comments', 'internal notes', 'note'] });
const tags = f('tags', 'Tags', 'tags', { wide: true, help: 'Separate with commas', importAs: ['labels', 'tag'] });
const followUp = f('follow_up_date', 'Schedule a follow-up', 'date', { virtual: true, help: 'Adds a follow-up task for this day', importAs: ['next follow up', 'follow up date', 'next followup', 'followup'] });
const links = (opts: Partial<Record<'company' | 'contact' | 'vendor' | 'investor' | 'opportunity', Partial<Field>>> = {}) => [
  f('company_id', 'Company', 'ref', { ref: 'companies', ...opts.company }),
  f('contact_id', 'Contact', 'ref', { ref: 'contacts', ...opts.contact }),
  f('vendor_id', 'Vendor', 'ref', { ref: 'vendors', ...more, ...opts.vendor }),
  f('investor_id', 'Investor or incubator', 'ref', { ref: 'investors', ...more, ...opts.investor }),
  f('opportunity_id', 'Opportunity', 'ref', { ref: 'opportunities', ...more, ...opts.opportunity }),
];
const added = { name: 'created_at', label: 'Newest first', desc: true };

export const ENTITIES: Record<EntityKey, Entity> = {
  companies: {
    key: 'companies', singular: 'company', plural: 'companies', nav: 'Companies & clients', title: 'name', view: 'companies_v', status: 'relationship_status', importable: true,
    fields: [
      f('name', 'Company name', 'text', { required: true, wide: true, importAs: ['company', 'organisation', 'organization', 'bank', 'client', 'account'] }),
      f('category', 'Business category', 'select', { options: ['Bank', 'NBFC', 'Fintech company', 'Insurance company', 'Payment gateway', 'Wealth management company', 'Financial institution', 'Other prospective customer'], default: 'Other prospective customer', importAs: ['type', 'company category', 'company type'] }),
      f('relationship_status', 'Relationship', 'select', { options: ['Prospect', 'In discussion', 'Partnership discussion', 'Client', 'Partner', 'Past client', 'Not interested', 'Archived'], default: 'Prospect', importAs: ['status'] }),
      priority, f('industry', 'Industry'), f('website', 'Website', 'url', { importAs: ['url', 'web', 'site'] }),
      f('location', 'Location', 'text', { importAs: ['city', 'address'] }), followUp,
      f('headquarters', 'Headquarters', 'text', { ...more, importAs: ['hq'] }),
      f('company_size', 'Company size', 'select', { ...more, options: ['1–10', '11–50', '51–200', '201–500', '501–1,000', '1,001–5,000', '5,001+'], importAs: ['size', 'employees'] }),
      f('lead_source', 'Source of lead', 'text', { ...more, importAs: ['source', 'lead source'] }),
      f('description', 'Description', 'textarea', { wide: true, ...more, importAs: ['about'] }), { ...notes, label: 'Internal notes' }, tags,
    ],
    columns: [{ name: 'title', label: 'Company', kind: 'link' }, { name: 'category', label: 'Category' }, { name: 'relationship_status', label: 'Relationship', kind: 'status' }, { name: 'opportunity_stage', label: 'Opportunity', kind: 'status' }, { name: 'contact_count', label: 'Contacts' }, { name: 'last_contacted_at', label: 'Last contacted', kind: 'datetime' }, { name: 'next_follow_up', label: 'Next follow-up', kind: 'date' }],
    filters: ['category', 'relationship_status', 'priority'],
    sorts: [added, { name: 'title', label: 'Name' }, { name: 'last_contacted_at', label: 'Recently contacted', desc: true }, { name: 'next_follow_up', label: 'Next follow-up' }],
  },
  contacts: {
    key: 'contacts', singular: 'contact', plural: 'contacts', nav: 'Contacts & compliance officers', title: 'full_name', view: 'contacts_v', status: 'relationship_status', importable: true,
    fields: [
      f('full_name', 'Full name', 'text', { required: true, wide: true, importAs: ['name', 'contact name', 'contact person', 'person'] }),
      f('company_id', 'Company', 'ref', { ref: 'companies', importAs: ['company name', 'organisation', 'organization', 'bank', 'employer'] }),
      f('designation', 'Designation', 'text', { importAs: ['title', 'job title', 'role', 'position'] }),
      f('contact_category', 'Contact category', 'select', { options: ['Chief Compliance Officer', 'Compliance Officer', 'AML Analyst', 'Money Laundering Reporting Officer', 'CTO', 'CFO', 'CEO', 'Founder', 'Product Manager', 'Technology Manager', 'Investor', 'Incubation Manager', 'Other professional'], default: 'Other professional', importAs: ['category', 'type'] }),
      f('email', 'Professional email', 'email', { importAs: ['email', 'email address', 'mail', 'e-mail', 'email id', 'mail id'] }),
      f('phone', 'Phone number', 'phone', { importAs: ['phone', 'mobile', 'mobile number', 'contact number', 'telephone', 'phone no', 'mobile no', 'whatsapp'] }),
      f('linkedin_url', 'LinkedIn profile', 'url', { importAs: ['linkedin', 'linkedin url'] }), followUp,
      f('department', 'Department', 'text', more), f('location', 'Location', 'text', { ...more, importAs: ['city'] }),
      f('relationship_status', 'Relationship', 'select', { ...more, options: ['New', 'Contacted', 'Engaged', 'Strong relationship', 'Unresponsive', 'Do not contact', 'Archived'], default: 'New', importAs: ['status'] }),
      f('vendor_id', 'Works at a vendor', 'ref', { ref: 'vendors', ...more, help: 'Choose a company, a vendor or an investor, not several' }),
      f('investor_id', 'Works at an investor', 'ref', { ref: 'investors', ...more }),
      f('last_contacted_at', 'Last contacted', 'datetime', { ...more, help: 'Updates itself when you log an interaction', importAs: ['last contacted', 'last contact', 'last contact date'] }), notes, tags,
    ],
    columns: [{ name: 'title', label: 'Name', kind: 'link' }, { name: 'designation', label: 'Designation' }, { name: 'organisation', label: 'Company' }, { name: 'email', label: 'Email', kind: 'email' }, { name: 'phone', label: 'Phone', kind: 'phone' }, { name: 'last_contacted_at', label: 'Last contacted', kind: 'datetime' }, { name: 'next_follow_up', label: 'Next follow-up', kind: 'date' }],
    filters: ['contact_category', 'relationship_status', 'company_id'],
    sorts: [added, { name: 'title', label: 'Name' }, { name: 'organisation', label: 'Company' }, { name: 'last_contacted_at', label: 'Recently contacted', desc: true }, { name: 'next_follow_up', label: 'Next follow-up' }],
  },
  vendors: {
    key: 'vendors', singular: 'vendor', plural: 'vendors', nav: 'Vendors & service providers', title: 'name', view: 'vendors_v', status: 'engagement_status', importable: true,
    fields: [
      f('name', 'Vendor name', 'text', { required: true, wide: true, importAs: ['vendor', 'company', 'company name', 'supplier', 'provider'] }),
      f('service_category', 'Service category', 'select', { options: ['Outsourced technical support', 'Customer support', 'Software development', 'Cloud services', 'Cybersecurity', 'IT infrastructure', 'Legal consulting', 'Accounting', 'Insurance', 'Marketing', 'Recruitment', 'Other'], default: 'Other', importAs: ['category', 'service', 'type'] }),
      f('engagement_status', 'Engagement status', 'select', { options: ['Identified', 'Researching', 'Contacted', 'Response received', 'Meeting scheduled', 'Quotation requested', 'Quotation received', 'Under evaluation', 'Negotiation', 'Contract signed', 'Active vendor', 'Rejected', 'Archived'], default: 'Identified', importAs: ['status'] }),
      f('contact_person', 'Contact person', 'text', { importAs: ['contact', 'contact name', 'poc'] }),
      f('email', 'Email', 'email', { importAs: ['email address', 'mail'] }), f('phone', 'Phone number', 'phone', { importAs: ['phone', 'mobile', 'contact number'] }),
      f('website', 'Website', 'url', { importAs: ['url'] }), followUp,
      f('services_offered', 'Services offered', 'textarea', { wide: true, importAs: ['services'] }),
      f('pricing', 'Pricing summary', 'text', { wide: true, help: 'Add detailed quotations from the vendor’s page', importAs: ['price', 'quotation', 'quote', 'cost'] }),
      f('contract_duration', 'Contract duration', 'text', { ...more, importAs: ['duration'] }), { ...priority, ...more }, f('location', 'Location', 'text', { ...more, importAs: ['city'] }),
      f('date_contacted', 'First contacted', 'date', { ...more, importAs: ['date contacted'] }),
      f('internal_assessment', 'Internal assessment', 'textarea', { wide: true, ...more, importAs: ['assessment'] }), notes, tags,
    ],
    columns: [{ name: 'title', label: 'Vendor', kind: 'link' }, { name: 'service_category', label: 'Service' }, { name: 'engagement_status', label: 'Status', kind: 'status' }, { name: 'contact_person', label: 'Contact person' }, { name: 'pricing', label: 'Pricing' }, { name: 'last_contacted_at', label: 'Last follow-up', kind: 'datetime' }, { name: 'next_follow_up', label: 'Next follow-up', kind: 'date' }],
    filters: ['service_category', 'engagement_status', 'priority'],
    sorts: [added, { name: 'title', label: 'Name' }, { name: 'last_contacted_at', label: 'Recently contacted', desc: true }, { name: 'next_follow_up', label: 'Next follow-up' }],
  },
  investors: {
    key: 'investors', singular: 'investor', plural: 'investors and incubators', nav: 'Investors & incubators', title: 'name', view: 'investors_v', status: 'application_status', importable: true,
    fields: [
      f('name', 'Name', 'text', { required: true, wide: true, importAs: ['investor', 'fund', 'incubator', 'organisation', 'programme', 'program'] }),
      f('type', 'Type', 'select', { options: ['Angel investor', 'Venture capital firm', 'Startup accelerator', 'Incubator', 'Government startup programme', 'Innovation hub', 'Grant provider'], default: 'Venture capital firm', importAs: ['category', 'investor type'] }),
      f('application_status', 'Application status', 'select', { options: ['Identified', 'Researching', 'Preparing application', 'Applied', 'In discussion', 'Interview scheduled', 'Due diligence', 'Accepted', 'Funded', 'Rejected', 'Archived'], default: 'Identified', importAs: ['status'] }),
      f('contact_person', 'Contact person', 'text', { importAs: ['contact', 'contact name', 'partner'] }), f('email', 'Email', 'email', { importAs: ['email address', 'mail'] }), f('phone', 'Phone number', 'phone', { importAs: ['phone', 'mobile'] }),
      f('deadline', 'Application deadline', 'date', { importAs: ['deadline', 'last date'] }), followUp,
      f('funding_opportunity', 'Funding opportunity', 'textarea', { wide: true, importAs: ['opportunity', 'programme details'] }),
      f('funding_range', 'Funding range', 'text', { ...more, importAs: ['ticket size', 'amount', 'cheque size'] }), f('focus_areas', 'Focus areas', 'text', { ...more, importAs: ['sector', 'focus', 'thesis'] }),
      f('website', 'Website', 'url', { ...more, importAs: ['url'] }), f('application_url', 'Application link', 'url', { ...more, importAs: ['apply link'] }),
      f('location', 'Location', 'text', { ...more, importAs: ['city'] }), { ...priority, ...more }, notes, tags,
    ],
    columns: [{ name: 'title', label: 'Name', kind: 'link' }, { name: 'type', label: 'Type' }, { name: 'application_status', label: 'Application', kind: 'status' }, { name: 'contact_person', label: 'Contact person' }, { name: 'deadline', label: 'Deadline', kind: 'date' }, { name: 'last_contacted_at', label: 'Last contacted', kind: 'datetime' }, { name: 'next_follow_up', label: 'Next follow-up', kind: 'date' }],
    filters: ['type', 'application_status', 'priority'],
    sorts: [added, { name: 'title', label: 'Name' }, { name: 'deadline', label: 'Deadline' }, { name: 'next_follow_up', label: 'Next follow-up' }],
  },
  opportunities: {
    key: 'opportunities', singular: 'opportunity', plural: 'opportunities', nav: 'Business opportunities', title: 'title', view: 'opportunities_v', status: 'stage',
    fields: [
      f('title', 'Opportunity name', 'text', { required: true, wide: true }), f('company_id', 'Company', 'ref', { ref: 'companies', required: true }), f('contact_id', 'Main contact', 'ref', { ref: 'contacts' }),
      f('stage', 'Stage', 'select', { options: STAGES, default: 'New lead' }), f('type', 'Type', 'select', { options: ['Client', 'Pilot', 'Partnership'], default: 'Client' }),
      f('product', 'Product', 'text', { help: 'For example CIP' }), priority, f('expected_close', 'Expected close', 'date'), followUp,
      f('value', 'Value', 'number', more), f('currency', 'Currency', 'select', { ...more, options: CURRENCY, default: 'INR' }), f('lost_reason', 'Reason lost', 'text', { ...more, wide: true }), notes, tags,
    ],
    columns: [{ name: 'title', label: 'Opportunity', kind: 'link' }, { name: 'company_name', label: 'Company' }, { name: 'stage', label: 'Stage', kind: 'status' }, { name: 'type', label: 'Type' }, { name: 'value', label: 'Value', kind: 'money' }, { name: 'expected_close', label: 'Expected close', kind: 'date' }, { name: 'next_follow_up', label: 'Next follow-up', kind: 'date' }],
    filters: ['stage', 'type', 'priority', 'company_id'],
    sorts: [added, { name: 'title', label: 'Name' }, { name: 'value', label: 'Highest value', desc: true }, { name: 'expected_close', label: 'Expected close' }],
  },
  interactions: {
    key: 'interactions', singular: 'interaction', plural: 'interactions', nav: 'Interactions', title: 'title', view: 'interactions_v', status: 'status',
    fields: [
      f('type', 'Type', 'select', { options: ['Email sent', 'Email received', 'Phone call', 'WhatsApp conversation', 'LinkedIn message', 'Meeting', 'Product demonstration', 'Follow-up discussion', 'Proposal sent', 'Other'], default: 'Phone call', required: true }),
      f('occurred_at', 'Date and time', 'datetime', { required: true }), ...links(),
      f('status', 'Status', 'select', { options: ['Completed', 'Scheduled', 'Cancelled'], default: 'Completed', help: 'Choose Scheduled for a meeting that hasn’t happened yet' }),
      f('summary', 'Summary', 'textarea', { required: true, wide: true }), f('outcome', 'Outcome', 'textarea', { wide: true }),
      f('next_action', 'Next action'), f('next_follow_up_date', 'Next follow-up date', 'date', { help: 'Adds a follow-up task for this day' }),
      f('duration_minutes', 'Duration in minutes', 'number', more), f('meeting_link', 'Meeting link', 'url', more),
    ],
    columns: [{ name: 'title', label: 'Interaction', kind: 'link' }, { name: 'occurred_at', label: 'When', kind: 'datetime' }, { name: 'status', label: 'Status', kind: 'status' }, { name: 'summary', label: 'Summary' }, { name: 'next_action', label: 'Next action' }, { name: 'source', label: 'Source' }],
    filters: ['type', 'status', 'company_id', 'contact_id'],
    sorts: [{ name: 'occurred_at', label: 'Most recent', desc: true }, { name: 'created_at', label: 'Recently added', desc: true }],
  },
  tasks: {
    key: 'tasks', singular: 'task', plural: 'tasks', nav: 'Tasks & follow-ups', title: 'title', view: 'tasks_v', status: 'effective_status',
    fields: [
      f('title', 'Title', 'text', { required: true, wide: true }), f('category', 'Category', 'select', { options: ['Follow-up', 'Call', 'Email', 'Meeting preparation', 'Proposal', 'Quotation', 'Document', 'Research', 'Other'], default: 'Follow-up' }),
      priority, f('due_date', 'Due date', 'date'), f('due_time', 'Due time', 'time'), ...links(),
      f('status', 'Status', 'select', { options: ['Pending', 'In progress', 'Completed', 'Cancelled'], default: 'Pending' }), f('assigned_to', 'Assigned to', 'member', more), f('description', 'Description', 'textarea', { wide: true }),
    ],
    columns: [{ name: 'title', label: 'Task', kind: 'link' }, { name: 'due_date', label: 'Due', kind: 'date' }, { name: 'effective_status', label: 'Status', kind: 'status' }, { name: 'priority', label: 'Priority', kind: 'status' }, { name: 'linked', label: 'For' }, { name: 'assigned_name', label: 'Assigned to' }],
    filters: ['effective_status', 'category', 'priority', 'assigned_to'],
    sorts: [{ name: 'due_at', label: 'Due soonest' }, added, { name: 'title', label: 'Title' }],
  },
  documents: {
    key: 'documents', singular: 'document', plural: 'documents', nav: 'Documents', title: 'name', view: 'documents_v',
    fields: [
      f('name', 'Document name', 'text', { required: true, wide: true }), f('category', 'Category', 'select', { options: ['Proposal', 'Quotation', 'Contract', 'Agreement', 'NDA', 'LOI', 'Presentation', 'Brochure', 'Compliance', 'Application', 'Other'], default: 'Other' }),
      ...links({ vendor: { group: 'main' } }), notes, tags,
    ],
    columns: [{ name: 'title', label: 'Document', kind: 'link' }, { name: 'category', label: 'Category' }, { name: 'linked', label: 'For' }, { name: 'size_bytes', label: 'Size', kind: 'size' }, { name: 'created_at', label: 'Added', kind: 'datetime' }],
    filters: ['category', 'company_id', 'vendor_id'], sorts: [added, { name: 'title', label: 'Name' }],
  },
  quotations: {
    key: 'quotations', singular: 'quotation', plural: 'quotations', nav: 'Quotations', title: 'title', view: 'quotations_v', status: 'status',
    fields: [
      f('title', 'What it covers', 'text', { required: true, wide: true }), f('vendor_id', 'Vendor', 'ref', { ref: 'vendors', required: true }),
      f('status', 'Status', 'select', { options: ['Requested', 'Received', 'Under review', 'Accepted', 'Rejected', 'Expired'], default: 'Received' }),
      f('amount', 'Amount', 'number'), f('currency', 'Currency', 'select', { options: CURRENCY, default: 'INR' }),
      f('billing_period', 'Billed', 'select', { options: ['One-time', 'Monthly', 'Quarterly', 'Half-yearly', 'Yearly', 'Per hour', 'Per user'] }), f('contract_duration', 'Contract duration'),
      f('requested_on', 'Requested on', 'date'), f('received_on', 'Received on', 'date'), f('valid_until', 'Valid until', 'date'), f('document_id', 'Attached document', 'ref', { ref: 'documents' }), notes,
    ],
    columns: [{ name: 'title', label: 'Quotation', kind: 'link' }, { name: 'vendor_name', label: 'Vendor' }, { name: 'amount', label: 'Amount', kind: 'money' }, { name: 'status', label: 'Status', kind: 'status' }, { name: 'valid_until', label: 'Valid until', kind: 'date' }],
    filters: ['status', 'vendor_id'], sorts: [added, { name: 'amount', label: 'Lowest amount' }, { name: 'valid_until', label: 'Valid until' }],
  },
};

export const ENTITY_KEYS = Object.keys(ENTITIES) as EntityKey[];
export const isEntity = (k: unknown): k is EntityKey => typeof k === 'string' && k in ENTITIES;
export const recordPath = (entity: EntityKey, id: string) => `/${entity}/${id}`;
export const LINK_FIELD: Partial<Record<EntityKey, string>> = { companies: 'company_id', contacts: 'contact_id', vendors: 'vendor_id', investors: 'investor_id', opportunities: 'opportunity_id', documents: 'document_id' };
export const REF_NAME: Record<string, string> = { company_id: 'company_name', contact_id: 'contact_name', vendor_id: 'vendor_name', investor_id: 'investor_name', opportunity_id: 'opportunity_name', document_id: 'document_name', assigned_to: 'assigned_name' };
/** Every column a filter or the AI may query on, beyond the form fields */
export const EXTRA_COLUMNS: Record<EntityKey, string[]> = {
  companies: ['last_contacted_at', 'next_follow_up', 'contact_count', 'opportunity_stage', 'created_at', 'updated_at'],
  contacts: ['organisation', 'next_follow_up', 'created_at', 'updated_at'],
  vendors: ['last_contacted_at', 'next_follow_up', 'quotation_count', 'created_at', 'updated_at'],
  investors: ['last_contacted_at', 'next_follow_up', 'created_at', 'updated_at'],
  opportunities: ['company_name', 'contact_name', 'is_open', 'next_follow_up', 'stage_changed_at', 'created_at', 'updated_at'],
  interactions: ['company_name', 'contact_name', 'vendor_name', 'investor_name', 'source', 'created_at'],
  tasks: ['effective_status', 'due_at', 'completed_at', 'company_name', 'contact_name', 'vendor_name', 'investor_name', 'opportunity_name', 'assigned_name', 'created_at'],
  documents: ['company_name', 'contact_name', 'vendor_name', 'investor_name', 'size_bytes', 'created_at'],
  quotations: ['vendor_name', 'created_at'],
};
export const effectiveStatusOptions = ['Overdue', 'Pending', 'In progress', 'Completed', 'Cancelled'];

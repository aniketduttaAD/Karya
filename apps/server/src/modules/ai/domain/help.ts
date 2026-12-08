// shortcut: a handful of articles matched by words; move to pgvector when there are tenant documents to search.
const ARTICLES = [
  {
    title: 'Invite a person',
    text: 'Open People, enter their email, choose a role and send the invitation. It is valid for 7 days.',
  },
  {
    title: 'Roles and permissions',
    text: 'Open Roles to create a role and tick what it may do. The Owner role cannot be changed.',
  },
  {
    title: 'Two-step sign-in',
    text: 'Open Security and turn on two-step sign-in. Owners and Admins need it before they can change anything.',
  },
  {
    title: 'Add another business',
    text: 'Use New business in the header. One account can belong to 5 businesses.',
  },
  {
    title: 'Activity log',
    text: 'Activity shows every change, who made it, and whether it was a person or the assistant.',
  },
  {
    title: 'Import a list of items, customers or suppliers',
    text: 'Open Items or Customers, choose Import from CSV or Excel, pick the file, press Check, then save the good rows. Item columns: code, name, kind, unit, tax, barcode. Customer columns: code, name, type, email, phone, taxid.',
  },
  {
    title: 'Prices and offers',
    text: 'Open Prices to make a price list, set item prices and add offers. Why this price shows each step.',
  },
  {
    title: 'Tax settings',
    text: 'Open Tax and add a named tax. Put the same name in the Tax code of an item.',
  },
  {
    title: 'Company and payment terms',
    text: 'Open Company to add a company, its currency, fiscal year and payment terms.',
  },
  {
    title: 'Assistant settings',
    text: 'Open AI to turn the assistant on or off and see how much was used today.',
  },
];

export const searchHelp = (query: string) => {
  const words = query
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 2);
  return ARTICLES.map((a) => ({
    a,
    hits: words.filter((w) => `${a.title} ${a.text}`.toLowerCase().includes(w)).length,
  }))
    .filter((r) => r.hits)
    .sort((x, y) => y.hits - x.hits)
    .slice(0, 3)
    .map((r) => r.a);
};

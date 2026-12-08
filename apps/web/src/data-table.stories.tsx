import { createColumnHelper } from '@tanstack/react-table';
import { DataTable } from './data-table.js';

type Row = { name: string; city: string };
const column = createColumnHelper<Row>();
const columns = [column.accessor('name', { header: 'Name' }), column.accessor('city', { header: 'City' })];

export default { title: 'DataTable' };

export const WithRows = () => (
  <DataTable caption="Customers" columns={columns} rows={[{ name: 'Asha Traders', city: 'Pune' }]} />
);
export const Empty = () => <DataTable caption="Customers" columns={columns} rows={[]} />;

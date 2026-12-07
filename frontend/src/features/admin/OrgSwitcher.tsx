import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { http } from '../../api/client';
import { useAuth } from '../../auth/AuthProvider';
import type { Organization } from '../../types';

/** Super admins have no organization of their own; this picks which one they're looking at. */
export function OrgSwitcher() {
  const { activeOrg, switchOrg } = useAuth();
  const navigate = useNavigate();
  const { data } = useQuery({
    queryKey: ['organizations'],
    queryFn: async () => (await http.get<{ data: Organization[] }>('/organizations')).data.data,
  });

  return (
    <select
      className="org-switch"
      value={activeOrg ?? ''}
      onChange={(e) => {
        switchOrg(e.target.value || null);
        navigate(e.target.value ? '/' : '/admin/organizations');
      }}
      aria-label="Organization"
    >
      <option value="">All organizations</option>
      {data?.map((o) => (
        <option key={o._id} value={o._id}>
          {o.name}
        </option>
      ))}
    </select>
  );
}

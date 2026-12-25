export type Membership = {
  family_id: string;
  family_name: string;
  email: string;
  display_name: string | null;
  is_admin: boolean;
  is_manager: boolean;
};

export type Person = {
  id: string;
  family_id: string;
  full_name: string;
  nickname: string | null;
  relationship: string | null;
  circle: 'nuclear' | 'extendida';
  birth_date: string | null;
  notes: string | null;
  user_id?: string | null;   // usuario de la app ligado a esta persona (para sus avisos)
  updated_by?: string | null;
};

export type FamilyUser = {
  family_id: string;
  user_id: string;
  email: string;
  display_name: string | null;
  is_admin: boolean;
  is_manager: boolean;
};

export type Invite = {
  family_id: string;
  email: string;
  display_name: string | null;
  is_admin: boolean;
  is_manager: boolean;
  created_at: string;
};

import { translate } from '@/lib/translations';
// Shared types between the API routes and the client app.

export type PromptStatus = "draft" | "published" | "archived";
export type Visibility = "team" | "private";

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  promptCount: number;
  /** "pending" only for the proposer's own (or admin's) not-yet-validated categories */
  status?: "approved" | "pending";
}

export type VariableType = "text" | "longtext" | "number" | "date" | "choice";
export const VARIABLE_TYPES: VariableType[] = ["text", "longtext", "number", "date", "choice"];

export interface Prompt {
  id: string;
  revision?: string;
  title: string;
  description: string;
  body: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  challengeId?: string | null;
  challengeTitle?: string | null;
  tags: string[];
  aiModel: string;
  difficulty: string;
  variables: string[];
  /** Type de saisie de chaque variable (texte par défaut). */
  variableTypes: Record<string, VariableType>;
  /** Valeurs proposées pour les variables de type « choice ». */
  variableOptions: Record<string, string[]>;
  status: PromptStatus;
  visibility: Visibility;
  organizationId?: string | null;
  accessTeamId?: string | null;
  contentScope?: 'community' | 'personal_private' | 'organization';
  authorEmail: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  avgRating: number;
  reviewCount: number;
  copyCount: number;
  score: number | null; // bayesian weighted score, null if fewer than 3 reviews
  isFavorite: boolean;
  myRating: number | null;
}

export interface Review {
  id: string;
  promptId: string;
  userEmail: string;
  userName: string;
  rating: number;
  comment: string;
  createdAt: string;
  isMine: boolean;
}

export interface CommentReaction {
  emoji: string;
  count: number;
  mine: boolean;
}

export interface PromptComment {
  id: string;
  promptId: string;
  parentId: string | null;
  body: string;
  mentions: string[];
  authorEmail: string;
  authorName: string;
  createdAt: string;
  editedAt: string | null;
  isMine: boolean;
  reactions: CommentReaction[];
  replies: PromptComment[];
}

export interface Kpis {
  totalPrompts: number;
  activeContributors: number;
  totalCopies: number;
  avgRating: number;
  communityReviews: number;
  newThisMonth: number;
}

export interface ActivityItem {
  id: string;
  type: string;
  actorName: string;
  actorEmail: string;
  promptId: string | null;
  promptTitle: string;
  detail: string;
  createdAt: string;
}

export interface ContributorProfile {
  email: string;
  name: string;
  team: string;
  title: string;
  color: string;
  promptCount: number;
  avgRating: number;
  copiesReceived: number;
  reviewsReceived: number;
  badges: string[];
  top3Count: number;
  joinedAt: string;
}

export interface Collection {
  id: string;
  canDelete?: boolean;
  name: string;
  description: string;
  ownerEmail: string;
  ownerName: string;
  isShared: boolean;
  createdAt: string;
  promptCount: number;
  prompts: { id: string; title: string }[];
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  promptId: string | null;
  badgeId?: string | null;
  isRead: boolean;
  createdAt: string;
}

export type AppRole = "Contributeur" | "Modérateur" | "Administrateur";

export interface Me {
  authenticated: boolean;
  email: string | null;
  name: string | null;
  role: AppRole | null;
  profile: {
    nickname?: string | null;
    hideIdentity?: boolean;
    team: string;
    title: string;
    color: string;
  } | null;
  stats: {
    prompts: number;
    published: number;
    drafts: number;
    favorites: number;
    avgRatingReceived: number;
    badges: string[];
  };
  unreadNotifications: number;
  /** False when the address must be confirmed before publishing, commenting, reacting or reviewing. */
  emailVerified?: boolean;
  badges: string[];
  /** Admins only: number of category proposals awaiting validation */
  pendingCategories?: number;
  /** Moderators + admins: number of AI model proposals awaiting validation */
  pendingModels?: number;
}

export interface TopPrompt {
  rank: number;
  prompt: Prompt;
}

export const BADGES: Record<string, { label: string; description: string }> = {
  first_prompt: { label: translate('en', 'badges.first.prompt'), description: translate('en', 'badges.published.a.first.prompt.to.the.hub') },
  top_contributor: { label: translate('en', 'badges.top.contributor'), description: translate('en', 'badges.published.5.or.more.prompts') },
  community_favorite: { label: translate('en', 'badges.community.favorite'), description: translate('en', 'badges.received.10.or.more.reviews') },
  top3_winner: { label: translate('en', 'mail.top.3.winner'), description: translate('en', 'badges.one.of.their.prompts.reached.the.top.3') },
  knowledge_builder: { label: translate('en', 'badges.knowledge.builder'), description: translate('en', 'badges.wrote.5.or.more.comments.and.reviews') },
};

export const AI_MODELS = [
  "Any model",
  "GPT-5",
  "Claude 4.5",
  "Gemini 3",
  "Llama 4",
  "Mistral Large",
];

export const DIFFICULTIES = ["Beginner", "Intermediate", "Advanced"];

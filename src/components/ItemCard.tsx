import { Link, useNavigate } from 'react-router-dom';
import { Calendar, Eye, Lock, MapPin, MessageSquare, PackageCheck } from 'lucide-react';
import { useState } from 'react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { FoundItem, LostItem } from '../types/domain';
import { CategoryIcon, StatusBadge } from './Badges';
import { Button } from './ui/Primitives';

interface FoundCardProps {
  type: 'found';
  item: FoundItem;
}

interface LostCardProps {
  type: 'lost';
  item: LostItem;
}

export function ItemCard(props: FoundCardProps | LostCardProps) {
  const { user, refreshConversations } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [openingChat, setOpeningChat] = useState(false);

  const isFound = props.type === 'found';
  const item = props.item;
  const detailPath = isFound ? `/found/${item.id}` : `/lost/${item.id}`;
  const isOwner = user?.id === item.reporter_id;
  const photo = item.photo_urls[0] || null;
  const dateStr = isFound ? (item as FoundItem).found_date : (item as LostItem).lost_date;
  const locationName = isFound
    ? (item as FoundItem).found_location.name
    : (item as LostItem).lost_location.name;

  const handleContact = async () => {
    if (!user) {
      showToast({
        title: 'Sign in required',
        description: 'Please sign in with your campus account to message the reporter.',
        tone: 'info',
      });
      navigate('/login');
      return;
    }
    if (isOwner) {
      navigate(detailPath);
      return;
    }
    setOpeningChat(true);
    try {
      const conv = await api.openConversation({ item_type: props.type, item_id: item.id });
      await refreshConversations();
      navigate(`/messages/${conv.id}`);
    } catch (err) {
      showToast({
        title: 'Could not open chat',
        description: err instanceof Error ? err.message : 'Please try again.',
        tone: 'error',
      });
    } finally {
      setOpeningChat(false);
    }
  };

  return (
    <article className="surface-card group flex flex-col overflow-hidden rounded-2xl transition duration-200 hover:border-[var(--border-strong)]">
      <Link
        to={detailPath}
        className="relative block aspect-[4/3] w-full overflow-hidden bg-[var(--bg-subtle)] hover:opacity-95"
      >
        {photo ? (
          <img
            src={photo}
            alt={item.title}
            loading="lazy"
            className="h-full w-full object-cover transition duration-200 ease-out group-hover:scale-[1.02]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
            <CategoryIcon icon={item.category?.icon} className="h-10 w-10 opacity-65" />
            <span className="text-sm font-medium">{item.category?.name}</span>
          </div>
        )}

        <div className="absolute inset-x-3 top-3 flex items-center justify-between gap-2">
          <span className="inline-flex rounded-full bg-[var(--bg-surface)] shadow-xs">
            <StatusBadge status={item.status} mode={props.type} />
          </span>
          <span className="font-mono-code tabular-nums type-caption rounded-lg bg-[#1D1D1F] px-2.5 py-1 font-semibold text-white">
            {item.reference_code}
          </span>
        </div>

        {item.photo_urls.length > 1 && (
          <span className="tabular-nums type-caption absolute bottom-3 right-3 rounded-lg bg-[#1D1D1F]/90 px-2.5 py-1 font-semibold text-white">
            +{item.photo_urls.length - 1} photos
          </span>
        )}
      </Link>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="type-caption inline-flex items-center gap-1.5 rounded-lg bg-[var(--bg-subtle)] px-2.5 py-1 font-semibold text-[var(--text-secondary)]">
            <CategoryIcon icon={item.category?.icon} className="h-3.5 w-3.5" />
            {item.category?.name}
          </span>
          {isFound && (item as FoundItem).category?.is_sensitive && (
            <span className="type-caption inline-flex items-center gap-1 font-semibold text-[var(--status-pending-fg)]">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Protected
            </span>
          )}
        </div>

        <Link
          to={detailPath}
          className="type-headline mt-3 line-clamp-1 text-[var(--text-primary)] hover:text-[var(--brand-teal)]"
        >
          {item.title}
        </Link>

        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-[var(--text-secondary)]">
          {item.description}
        </p>

        <dl className="mt-4 space-y-2 border-t border-[var(--border-subtle)] pt-3 text-sm text-[var(--text-secondary)]">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
            <dt className="sr-only">{isFound ? 'Found date' : 'Lost date'}</dt>
            <dd className="tabular-nums">{isFound ? `Found ${dateStr}` : `Lost ${dateStr}`}</dd>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
            <dt className="sr-only">Location</dt>
            <dd className="truncate">{locationName}</dd>
          </div>
          {isFound && (
            <div className="flex items-center gap-2">
              <PackageCheck className="h-4 w-4 shrink-0 text-[var(--brand-teal)]" aria-hidden="true" />
              <dt className="sr-only">Collection location</dt>
              <dd className="truncate font-semibold text-[var(--text-primary)]">
                {(item as FoundItem).current_keeping_location}
              </dd>
            </div>
          )}
        </dl>

        <div className="mt-5 flex items-center gap-2 pt-1">
          <Link to={detailPath} className="ui-btn ui-btn-secondary flex-1">
            <Eye className="h-4 w-4" aria-hidden="true" />
            Details
          </Link>
          {!isOwner && item.status !== 'returned' && item.status !== 'archived' && (
            <Button
              variant="primary"
              loading={openingChat}
              onClick={handleContact}
              className="flex-1"
            >
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              {isFound ? 'Contact' : 'Found It'}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

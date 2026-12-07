"use client";

import * as React from "react";
import { fromZonedTime } from "date-fns-tz";
import {
  Calendar,
  LogOut,
  RotateCcw,
  Share2,
  Shield,
  ShieldCheck,
  Trash2,
  UserPlus,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getTodayTripDate, toTripDate } from "@/lib/money";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import type { Member, Trip } from "@/lib/types";
import { toast } from "sonner";

interface PeopleViewProps {
  trip: Trip;
  members: Member[];
  me: Member;
  onOpenShare: () => void;
  onMutated: () => void;
}

export function PeopleView({
  trip,
  members,
  me,
  onOpenShare,
  onMutated,
}: PeopleViewProps) {
  const isAdmin = me.role === "admin";
  const isActiveTrip = trip.status === "active";
  const todayInTz = React.useMemo(
    () => getTodayTripDate(trip.timezone),
    [trip.timezone]
  );

  // Add member modal
  const [addOpen, setAddOpen] = React.useState(false);
  const [newName, setNewName] = React.useState("");
  const [newJoinDate, setNewJoinDate] = React.useState(todayInTz);
  const [newUpi, setNewUpi] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  // Backdate join or mark-left modal
  const [dateModal, setDateModal] = React.useState<{
    member: Member;
    mode: "joined" | "left";
    dateValue: string;
  } | null>(null);

  // Self UPI edit
  const [upiDraft, setUpiDraft] = React.useState(me.upi_id ?? "");

  React.useEffect(() => {
    setUpiDraft(me.upi_id ?? "");
  }, [me.upi_id]);

  const patchMember = async (
    memberId: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    try {
      await apiFetch(`/api/trips/${trip.id}/members/${memberId}`, {
        method: "PATCH",
        tripId: trip.id,
        body: JSON.stringify(payload),
      });
      toast.success(successMsg);
      onMutated();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : "Failed to update member"
      );
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSubmitting(true);
    try {
      const joinedIso = fromZonedTime(
        `${newJoinDate}T09:00:00`,
        trip.timezone
      ).toISOString();

      await apiFetch(`/api/trips/${trip.id}/members`, {
        method: "POST",
        tripId: trip.id,
        body: JSON.stringify({
          name: newName.trim(),
          role: "member",
          joined_at: joinedIso,
          upi_id: newUpi.trim() || null,
        }),
      });
      toast.success(`Added ${newName.trim()}`);
      setAddOpen(false);
      setNewName("");
      setNewUpi("");
      onMutated();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : "Failed to add member"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveDateModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dateModal) return;
    const { member, mode, dateValue } = dateModal;

    if (mode === "joined") {
      const iso = fromZonedTime(
        `${dateValue}T00:00:00`,
        trip.timezone
      ).toISOString();
      await patchMember(
        member.id,
        { joined_at: iso },
        `Updated ${member.name}'s join date to ${dateValue}`
      );
    } else {
      const iso = fromZonedTime(
        `${dateValue}T23:59:59`,
        trip.timezone
      ).toISOString();
      await patchMember(
        member.id,
        { left_at: iso },
        `Marked ${member.name} as left after ${dateValue}`
      );
    }
    setDateModal(null);
  };

  const handleDeleteMember = async (member: Member) => {
    try {
      await apiFetch(`/api/trips/${trip.id}/members/${member.id}`, {
        method: "DELETE",
        tripId: trip.id,
      });
      toast.success(`Removed ${member.name}`);
      onMutated();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : "Could not remove member"
      );
    }
  };

  const adminCount = members.filter((m) => m.role === "admin").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">People &amp; Roles</h2>
          <p className="text-sm text-muted-foreground">
            Join and leave dates control expense eligibility automatically.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onOpenShare}
            className="min-h-10 rounded-xl"
          >
            <Share2 className="size-4 mr-1.5" />
            Invite Link
          </Button>
          {isAdmin && isActiveTrip && (
            <Button
              type="button"
              onClick={() => {
                setNewJoinDate(trip.start_date);
                setAddOpen(true);
              }}
              className="min-h-10 rounded-xl bg-primary text-primary-foreground"
            >
              <UserPlus className="size-4 mr-1.5" />
              Add Member
            </Button>
          )}
        </div>
      </div>

      {/* My UPI ID quick setting (for INR) */}
      {trip.base_currency === "INR" && isActiveTrip && (
        <Card className="rounded-xl">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1 space-y-1">
              <Label htmlFor="my-upi-id" className="text-xs font-semibold">
                Your UPI ID (for receiving settlement payments)
              </Label>
              <Input
                id="my-upi-id"
                placeholder="e.g. aman@okaxis"
                value={upiDraft}
                onChange={(e) => setUpiDraft(e.target.value)}
                className="min-h-10 rounded-xl"
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                patchMember(
                  me.id,
                  { upi_id: upiDraft.trim() || null },
                  "Updated your UPI ID"
                )
              }
              className="min-h-10 rounded-xl"
            >
              Save UPI
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Member Cards */}
      <div className="space-y-2.5">
        {members.map((m) => {
          const isMe = m.id === me.id;
          const joinDate = toTripDate(m.joined_at, trip.timezone);
          const leaveDate = m.left_at
            ? toTripDate(m.left_at, trip.timezone)
            : null;

          return (
            <Card key={m.id} className="rounded-xl">
              <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className="size-10 rounded-full flex items-center justify-center text-sm font-bold text-white shrink-0"
                    style={{ backgroundColor: m.color }}
                  >
                    {m.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-base truncate">
                        {m.name}
                      </span>
                      {isMe && (
                        <Badge variant="secondary" className="text-[10px]">
                          You
                        </Badge>
                      )}
                      <Badge
                        variant={m.role === "admin" ? "default" : "outline"}
                        className="text-[10px]"
                      >
                        {m.role === "admin" ? "Admin" : "Member"}
                      </Badge>
                      {leaveDate && (
                        <Badge
                          variant="outline"
                          className="text-[10px] border-warning text-warning"
                        >
                          Left {leaveDate}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Joined {joinDate}
                      {m.upi_id ? ` · UPI: ${m.upi_id}` : ""}
                    </p>
                  </div>
                </div>

                {isActiveTrip && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isAdmin && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setDateModal({
                              member: m,
                              mode: "joined",
                              dateValue: joinDate,
                            })
                          }
                          className="h-9 rounded-lg text-xs"
                        >
                          <Calendar className="size-3.5 mr-1" />
                          Join Date
                        </Button>

                        {m.left_at ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              patchMember(
                                m.id,
                                { rejoin: true },
                                `${m.name} rejoined the trip`
                              )
                            }
                            className="h-9 rounded-lg text-xs"
                          >
                            <RotateCcw className="size-3.5 mr-1" />
                            Rejoin
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setDateModal({
                                member: m,
                                mode: "left",
                                dateValue: todayInTz,
                              })
                            }
                            className="h-9 rounded-lg text-xs"
                          >
                            <LogOut className="size-3.5 mr-1" />
                            Mark Left
                          </Button>
                        )}

                        {m.role === "member" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              patchMember(
                                m.id,
                                { role: "admin" },
                                `Promoted ${m.name} to admin`
                              )
                            }
                            className="h-9 rounded-lg text-xs"
                          >
                            <ShieldCheck className="size-3.5 mr-1" />
                            Promote
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={adminCount <= 1}
                            onClick={() =>
                              patchMember(
                                m.id,
                                { role: "member" },
                                `Changed ${m.name} to member`
                              )
                            }
                            className="h-9 rounded-lg text-xs"
                          >
                            <Shield className="size-3.5 mr-1" />
                            Demote
                          </Button>
                        )}

                        {!isMe && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove ${m.name}`}
                            onClick={() => handleDeleteMember(m)}
                            className="size-9 rounded-lg text-destructive hover:text-destructive"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        )}
                      </>
                    )}

                    {!isAdmin && isMe && !m.left_at && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const iso = fromZonedTime(
                            `${todayInTz}T23:59:59`,
                            trip.timezone
                          ).toISOString();
                          void patchMember(
                            m.id,
                            { left_at: iso },
                            "Marked yourself as left from this trip"
                          );
                        }}
                        className="h-9 rounded-lg text-xs"
                      >
                        <LogOut className="size-3.5 mr-1" />
                        Leave Trip
                      </Button>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Add Member Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle>Add a member</DialogTitle>
            <DialogDescription>
              Pre-add a friend to the trip and set their join date.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddMember} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="add-member-name">Name</Label>
              <Input
                id="add-member-name"
                required
                maxLength={60}
                placeholder="e.g. Riya"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="min-h-11 rounded-xl"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="add-member-date">Join date</Label>
              <Input
                id="add-member-date"
                type="date"
                required
                value={newJoinDate}
                onChange={(e) => setNewJoinDate(e.target.value)}
                className="min-h-11 rounded-xl"
              />
            </div>
            {trip.base_currency === "INR" && (
              <div className="space-y-1.5">
                <Label htmlFor="add-member-upi">UPI ID (optional)</Label>
                <Input
                  id="add-member-upi"
                  placeholder="e.g. riya@okicici"
                  value={newUpi}
                  onChange={(e) => setNewUpi(e.target.value)}
                  className="min-h-11 rounded-xl"
                />
              </div>
            )}
            <Button
              type="submit"
              disabled={submitting}
              className="w-full min-h-11 rounded-xl bg-primary text-primary-foreground"
            >
              {submitting ? "Adding..." : "Add Member"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Join / Leave Date Dialog */}
      <Dialog
        open={Boolean(dateModal)}
        onOpenChange={(v) => !v && setDateModal(null)}
      >
        <DialogContent className="sm:max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle>
              {dateModal?.mode === "joined"
                ? `Edit Join Date — ${dateModal.member.name}`
                : `Mark Left — ${dateModal?.member.name}`}
            </DialogTitle>
            <DialogDescription>
              {dateModal?.mode === "joined"
                ? "Members are eligible for expenses dated on or after their join date."
                : "Members remain eligible up through their leave date and are excluded after."}
            </DialogDescription>
          </DialogHeader>
          {dateModal && (
            <form onSubmit={handleSaveDateModal} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="member-date-input">Date ({trip.timezone})</Label>
                <Input
                  id="member-date-input"
                  type="date"
                  required
                  value={dateModal.dateValue}
                  onChange={(e) =>
                    setDateModal({ ...dateModal, dateValue: e.target.value })
                  }
                  className="min-h-11 rounded-xl"
                />
              </div>
              <Button
                type="submit"
                className="w-full min-h-11 rounded-xl bg-primary text-primary-foreground"
              >
                Save Date
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

package handoff

import (
	"slices"

	"github.com/AlhasanIQ/planmaxx/internal/digest"
	"github.com/AlhasanIQ/planmaxx/internal/prompts"
	"github.com/AlhasanIQ/planmaxx/internal/reviewxml"
	"github.com/AlhasanIQ/planmaxx/internal/session"
)

func Format(s session.Session, updateNotice string) string {
	canonical := digest.DraftFromState(s)
	feedback := s.Digest
	feedback.ReviewerDecisions = additionalFeedback(feedback.ReviewerDecisions, canonical.ReviewerDecisions)
	feedback.PromotedSideAnswers = additionalFeedback(feedback.PromotedSideAnswers, canonical.PromotedSideAnswers)
	return prompts.ApprovedHandoff(reviewxml.Handoff(s), feedback,
		len(canonical.ReviewerDecisions)+len(canonical.PromotedSideAnswers)+len(feedback.ReviewerDecisions)+len(feedback.PromotedSideAnswers) == 0,
		updateNotice,
	)
}

func additionalFeedback(approved, canonical []string) []string {
	var extra []string
	for _, item := range approved {
		if !slices.Contains(canonical, item) {
			extra = append(extra, item)
		}
	}
	return extra
}

package cli

import (
	"context"
	_ "embed"
	"fmt"
	"io"
	"os"
	"os/signal"

	"github.com/AlhasanIQ/planmaxx/internal/version"

	"github.com/spf13/cobra"
)

//go:embed THIRD_PARTY_NOTICES.txt
var notices string

func Execute(stdout io.Writer, stderr io.Writer) error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	return NewRootCommand(stdout, stderr).ExecuteContext(ctx)
}

func NewRootCommand(stdout io.Writer, stderr io.Writer) *cobra.Command {
	cmd := &cobra.Command{
		Use:           "planmaxx",
		Short:         "Review coding-agent plans in a local browser workflow",
		Version:       version.Version,
		SilenceUsage:  true,
		SilenceErrors: true,
	}
	cmd.SetVersionTemplate(version.String())
	cmd.SetOut(stdout)
	cmd.SetErr(stderr)
	cmd.AddCommand(newReviewCommand(stdout, stderr))
	cmd.AddCommand(newInitCommand())
	cmd.AddCommand(newSkillCommand(stdout, stderr))
	cmd.AddCommand(newClaudeSessionHookCommand())
	cmd.AddCommand(newUpdateCommand(stdout))
	cmd.AddCommand(newDoctorCommand(stdout))
	cmd.AddCommand(newSnapshotCommand(stdout))
	cmd.AddCommand(newVersionCommand(stdout))
	cmd.AddCommand(&cobra.Command{
		Use:   "licenses",
		Short: "Print third-party license notices",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			_, err := io.WriteString(stdout, notices)
			return err
		},
	})
	return cmd
}

func newVersionCommand(stdout io.Writer) *cobra.Command {
	return &cobra.Command{
		Use:   "version",
		Short: "Print version information",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			_, err := fmt.Fprint(stdout, version.String())
			return err
		},
	}
}

#!/bin/sh
# Runs the site locally with drafts, from wherever this is run.
cd "$(dirname "$0")" && exec hugo server --buildDrafts

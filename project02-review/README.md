# Project 02 review checkpoint

This directory contains the integrated Staging candidate, its serving manifest, Flutter sources, and the WEB-T07 visual backlog. Production main is not changed by this review branch.

To run the preview, set STAGING_PUBLISHABLE and SAFWAT_TLS_DIRECTORY in the authorized local launcher and run node review-server.cjs from this directory. Use only the Staging publishable key. Keep TLS private material outside the repository. The serving configuration validates TLS and binds only to loopback.

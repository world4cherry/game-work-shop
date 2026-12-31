"""Local consistency checks for issuer-controlled originals, never a signer.

The channel owner must supply an independently authenticated decision and the
trusted evidence record. These routines cannot grant permission or upload.
"""
import re
from inspection import VERSION, digest, regular, require


def select_original(directory, evidence, decision, channel):
    if decision is None:
        return None  # No prior authorized version. Stop distribution.
    require(evidence['target'] == decision['target'] == 'workshop' and
            evidence['scope'] == 'engineering-only' and evidence['state'] == 'built-pending-review' and
            decision['decision'] == 'approved' and decision['channel'] == channel and channel and
            decision['owner'] and decision['issued'] and decision['authorization'],
            'No applicable workshop decision')
    for field in ('commit', 'version', 'sha256', 'batch'):
        require(evidence[field] == decision[field], 'Mismatched decision ' + field)
    require(set(decision['reviews']) == set(evidence['pending']) and all(decision['reviews'].values()),
            'Incomplete independent review')
    require(re.fullmatch(VERSION, evidence['version'], re.ASCII), 'Invalid original version')
    path = directory / ('AI-Workshop-v' + evidence['version'] + '.zip')
    regular(path)
    require(digest(path) == decision['sha256'], 'Replaced original')
    return path

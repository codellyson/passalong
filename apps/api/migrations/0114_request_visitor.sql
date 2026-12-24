-- Where a website chat was started from, for the team's Details panel (src/chat.ts, visitorOf).

-- JSON {city, country, zone, device} from the conversation's first message, or '' when unknown.
-- Never the IP address.
ALTER TABLE request ADD COLUMN visitor TEXT NOT NULL DEFAULT '';

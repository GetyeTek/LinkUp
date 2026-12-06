import { createClient } from '@supabase/supabase-js';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const TARGET_COURSE = (process.env.TARGET_COURSE || '').trim().toLowerCase();
const GATEWAY_URL = (process.env.GATEWAY_URL || 'https://linkup-gateway.getyeteklu2.workers.dev').replace(/\/$/, '');

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.');
    process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false }
});

const tempDir = path.join(process.cwd(), 'temp_migrate');
if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

function ensureReleaseExists(tag, courseName) {
    try {
        execSync(`gh release view "${tag}"`, { stdio: 'pipe' });
    } catch (e) {
        console.log(`📦 Creating new GitHub Release tag: ${tag}...`);
        execSync(`gh release create "${tag}" --title "Audio Lectures: ${courseName}" --notes "Automated CDN audio assets for ${courseName}"`, { stdio: 'inherit' });
    }
}

async function main() {
    console.log('======================================================');
    console.log('🚀 MIGRATING SUPABASE AUDIO TO GITHUB RELEASES (CDN)');
    console.log(`🌐 Gateway Base URL: ${GATEWAY_URL}`);
    if (TARGET_COURSE) console.log(`🎯 Targeted Course: ${TARGET_COURSE}`);
    console.log('======================================================\n');

    let query = supabase
        .from('book_audio_lessons')
        .select('id, course_code, chapter_title, section_title, audio_url')
        .eq('status', 'ready');

    if (TARGET_COURSE) {
        const cSpace = TARGET_COURSE.replace(/_/g, ' ');
        const cUnderscore = TARGET_COURSE.replace(/\s+/g, '_');
        query = query.or(`course_code.ilike."${cSpace}",course_code.ilike."${cUnderscore}"`);
    }

    const { data: lessons, error } = await query;
    if (error) {
        console.error('❌ Failed to fetch lessons from database:', error.message);
        process.exit(1);
    }

    // Filter to only lessons currently pointing to Supabase storage
    const toMigrate = (lessons || []).filter(l => l.audio_url && l.audio_url.includes('supabase.co'));
    console.log(`📋 Found ${toMigrate.length} lesson(s) to migrate.\n`);

    if (toMigrate.length === 0) {
        console.log('✨ All ready lessons are already migrated to Cloudflare/GitHub. Nothing to do!');
        return;
    }

    const createdTags = new Set();
    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < toMigrate.length; i++) {
        const lesson = toMigrate[i];
        const cleanCourse = (lesson.course_code || 'misc')
            .toLowerCase()
            .trim()
            .replace(/\s+/g, '_')
            .replace(/[^a-z0-9_\-]/g, '');

        const releaseTag = `audio-${cleanCourse}`;
        const filename = `${lesson.id}.mp3`;
        const storagePath = `${cleanCourse}/${filename}`;
        const localFile = path.join(tempDir, filename);

        console.log(`[${i + 1}/${toMigrate.length}] [${lesson.course_code}] ${lesson.section_title}...`);

        try {
            // 1. Ensure course release tag exists
            if (!createdTags.has(releaseTag)) {
                ensureReleaseExists(releaseTag, lesson.course_code);
                createdTags.add(releaseTag);
            }

            // 2. Download MP3 from Supabase Storage
            const { data: blob, error: dlErr } = await supabase.storage
                .from('book-audio-lectures')
                .download(storagePath);

            if (dlErr || !blob) {
                throw new Error(`Download from Supabase storage failed: ${dlErr?.message || 'Empty file'}`);
            }

            const arrayBuf = await blob.arrayBuffer();
            fs.writeFileSync(localFile, Buffer.from(arrayBuf));

            // 3. Upload to GitHub Release
            execSync(`gh release upload "${releaseTag}" "${localFile}" --clobber`, { stdio: 'pipe' });

            // 4. Update audio_url in database to Cloudflare Gateway URL
            const newAudioUrl = `${GATEWAY_URL}/audio/${cleanCourse}/${filename}`;
            const { error: dbErr } = await supabase
                .from('book_audio_lessons')
                .update({ audio_url: newAudioUrl, updated_at: new Date().toISOString() })
                .eq('id', lesson.id);

            if (dbErr) {
                throw new Error(`Database URL update failed: ${dbErr.message}`);
            }

            successCount++;
            console.log(`   ✅ Migrated -> ${newAudioUrl}`);
        } catch (err) {
            failCount++;
            console.error(`   ❌ Failed: ${err.message}`);
        } finally {
            if (fs.existsSync(localFile)) fs.unlinkSync(localFile);
        }
    }

    console.log('\n======================================================');
    console.log(`🎉 MIGRATION FINISHED!`);
    console.log(`   • Successfully migrated: ${successCount} / ${toMigrate.length}`);
    console.log(`   • Failures:              ${failCount}`);
    console.log(`   • Safety: Zero files deleted from Supabase (safe for your manual check).`);
    console.log('======================================================');
}

main().catch(err => {
    console.error('Fatal migration error:', err);
    process.exit(1);
});
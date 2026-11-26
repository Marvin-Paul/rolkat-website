<?php
get_header();
while (have_posts()) :
    the_post();
    $job_id = get_the_ID();
    $is_open = rolkat_job_is_public($job_id);
    $department = get_post_meta($job_id, '_rolkat_job_department', true);
    $location = get_post_meta($job_id, '_rolkat_job_location', true);
    $job_type = get_post_meta($job_id, '_rolkat_job_type', true);
    $salary = get_post_meta($job_id, '_rolkat_job_salary_range', true);
    $deadline = get_post_meta($job_id, '_rolkat_job_deadline', true);
    $requirements = get_post_meta($job_id, '_rolkat_job_requirements', true);
    ?>
    <main id="main-content">
        <header class="page-hero">
            <div class="container">
                <p class="eyebrow"><a href="<?php echo esc_url(get_post_type_archive_link('job_listing')); ?>"><?php esc_html_e('Job Opportunities', 'rolkat'); ?></a> / <?php echo esc_html($department); ?></p>
                <span class="section-title-accent" aria-hidden="true"></span>
                <h1><?php the_title(); ?></h1>
                <ul class="job-meta-list">
                    <li><i data-lucide="briefcase" aria-hidden="true"></i><?php echo esc_html($job_type); ?></li>
                    <li><i data-lucide="map-pin" aria-hidden="true"></i><?php echo esc_html($location); ?></li>
                    <?php if ($salary) : ?><li><?php echo esc_html($salary); ?></li><?php endif; ?>
                </ul>
                <?php if ($deadline) : ?><p><?php printf(esc_html__('Apply by %s', 'rolkat'), esc_html($deadline)); ?></p><?php endif; ?>
                <?php if (!$is_open) : ?><p class="job-closed-notice"><?php esc_html_e('This position is no longer accepting applications.', 'rolkat'); ?></p><?php endif; ?>
            </div>
        </header>
        <section class="section">
            <div class="container job-detail-layout">
                <article class="job-description page-content">
                    <h2><?php esc_html_e('About the role', 'rolkat'); ?></h2>
                    <?php the_content(); ?>
                    <?php if ($requirements) : ?>
                        <h2><?php esc_html_e('What you will bring', 'rolkat'); ?></h2>
                        <?php echo wpautop(esc_html($requirements)); ?>
                    <?php endif; ?>
                </article>
                <?php if ($is_open) : ?>
                    <aside class="job-application-panel">
                        <h2><?php esc_html_e('Apply for this role', 'rolkat'); ?></h2>
                        <p><?php esc_html_e('Complete the form below. Your CV must be a PDF or DOCX file no larger than 5 MB.', 'rolkat'); ?></p>
                        <form class="job-application-form" data-job-application enctype="multipart/form-data">
                            <input type="hidden" name="job_id" value="<?php echo esc_attr($job_id); ?>">
                            <div class="field"><label for="applicant-name"><?php esc_html_e('Full name *', 'rolkat'); ?></label><input id="applicant-name" name="applicant_name" autocomplete="name" required maxlength="190"></div>
                            <div class="field"><label for="applicant-email"><?php esc_html_e('Email address *', 'rolkat'); ?></label><input id="applicant-email" name="email" type="email" autocomplete="email" required maxlength="190"></div>
                            <div class="field"><label for="applicant-phone"><?php esc_html_e('Phone number *', 'rolkat'); ?></label><input id="applicant-phone" name="phone" type="tel" autocomplete="tel" required maxlength="60"></div>
                            <div class="field"><label for="applicant-resume"><?php esc_html_e('CV (PDF or DOCX, max 5 MB) *', 'rolkat'); ?></label>
                                <label class="job-resume-drop" for="applicant-resume"><i data-lucide="upload" aria-hidden="true"></i><span data-resume-name><?php esc_html_e('Choose or drop your CV', 'rolkat'); ?></span><input id="applicant-resume" name="resume" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" required></label>
                            </div>
                            <div class="field"><label for="applicant-cover-letter"><?php esc_html_e('Cover letter (optional)', 'rolkat'); ?></label><textarea id="applicant-cover-letter" name="cover_letter" rows="5" maxlength="20000"></textarea></div>
                            <div class="field"><label for="applicant-portfolio"><?php esc_html_e('Portfolio URL (optional)', 'rolkat'); ?></label><input id="applicant-portfolio" name="portfolio_url" type="url" maxlength="2048"></div>
                            <div class="jobs-honeypot" aria-hidden="true"><label for="rolkat-application-trap"><?php esc_html_e('Leave this field empty', 'rolkat'); ?></label><input id="rolkat-application-trap" name="rolkat_application_trap" tabindex="-1" autocomplete="new-password"></div>
                            <button class="button" type="submit" data-submit-application><?php esc_html_e('Submit application', 'rolkat'); ?></button>
                            <p class="job-form-message" data-form-message role="status" aria-live="polite"></p>
                        </form>
                    </aside>
                <?php endif; ?>
            </div>
        </section>
    </main>
    <?php
endwhile;
get_footer();

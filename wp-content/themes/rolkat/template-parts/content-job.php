<?php
$job_id = get_the_ID();
$department = get_post_meta($job_id, '_rolkat_job_department', true);
$location = get_post_meta($job_id, '_rolkat_job_location', true);
$job_type = get_post_meta($job_id, '_rolkat_job_type', true);
$salary = get_post_meta($job_id, '_rolkat_job_salary_range', true);
$deadline = get_post_meta($job_id, '_rolkat_job_deadline', true);
?>
<article class="job-card" data-job-card
    data-department="<?php echo esc_attr($department); ?>"
    data-location="<?php echo esc_attr($location); ?>"
    data-job-type="<?php echo esc_attr($job_type); ?>"
    data-search="<?php echo esc_attr(strtolower(get_the_title() . ' ' . $department . ' ' . $location)); ?>">
    <p class="eyebrow"><?php echo esc_html($department); ?></p>
    <h2><a href="<?php echo esc_url(get_permalink()); ?>"><?php the_title(); ?></a></h2>
    <p><?php echo esc_html(has_excerpt() ? get_the_excerpt() : wp_trim_words(wp_strip_all_tags(get_the_content()), 32)); ?></p>
    <ul class="job-meta-list">
        <li><i data-lucide="briefcase" aria-hidden="true"></i><?php echo esc_html($job_type); ?></li>
        <li><i data-lucide="map-pin" aria-hidden="true"></i><?php echo esc_html($location); ?></li>
        <?php if ($salary) : ?><li><?php echo esc_html($salary); ?></li><?php endif; ?>
    </ul>
    <div class="job-card-footer">
        <?php if ($deadline) : ?><span><?php printf(esc_html__('Apply by %s', 'rolkat'), esc_html($deadline)); ?></span><?php endif; ?>
        <a class="text-link" href="<?php echo esc_url(get_permalink()); ?>"><?php esc_html_e('View role', 'rolkat'); ?> <i data-lucide="arrow-right" aria-hidden="true"></i></a>
    </div>
</article>
